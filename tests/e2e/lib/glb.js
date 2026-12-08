'use strict';

const fs = require('fs');

const GLB_MAGIC = 0x46546C67; // 'glTF'
const CHUNK_JSON = 0x4E4F534A; // 'JSON'
const CHUNK_BIN = 0x004E4942;  // 'BIN\0'

const COMPONENT_SIZE = {
  5120: 1, // BYTE
  5121: 1, // UNSIGNED_BYTE
  5122: 2, // SHORT
  5123: 2, // UNSIGNED_SHORT
  5125: 4, // UNSIGNED_INT
  5126: 4  // FLOAT
};

const TYPE_COUNT = {
  SCALAR: 1,
  VEC2: 2,
  VEC3: 3,
  VEC4: 4,
  MAT2: 4,
  MAT3: 9,
  MAT4: 16
};

function parseGlb(filePath) {
  const buf = fs.readFileSync(filePath);
  if (buf.length < 12) {
    throw new Error(`Invalid GLB (${filePath}): file too small (${buf.length} bytes)`);
  }
  const magic = buf.readUInt32LE(0);
  const version = buf.readUInt32LE(4);
  const length = buf.readUInt32LE(8);
  if (magic !== GLB_MAGIC) {
    throw new Error(`Invalid GLB (${filePath}): bad magic 0x${magic.toString(16)}`);
  }
  if (version !== 2) {
    throw new Error(`Invalid GLB (${filePath}): unsupported version ${version}`);
  }
  if (length !== buf.length) {
    throw new Error(`Invalid GLB (${filePath}): header length ${length} !== buffer length ${buf.length}`);
  }

  let offset = 12;
  let gltf = null;
  let binBuffer = null;

  while (offset + 8 <= buf.length) {
    const chunkLen = buf.readUInt32LE(offset);
    const chunkType = buf.readUInt32LE(offset + 4);
    const dataStart = offset + 8;
    const dataEnd = dataStart + chunkLen;
    if (dataEnd > buf.length) {
      throw new Error(`Invalid GLB (${filePath}): chunk exceeds file length`);
    }
    if (chunkType === CHUNK_JSON) {
      const jsonStr = buf.toString('utf8', dataStart, dataEnd).replace(/\0+$/, '');
      gltf = JSON.parse(jsonStr);
    } else if (chunkType === CHUNK_BIN) {
      binBuffer = buf.subarray(dataStart, dataEnd);
    }
    offset = dataEnd;
  }

  if (!gltf) {
    throw new Error(`Invalid GLB (${filePath}): missing JSON chunk`);
  }

  const nodes = gltf.nodes || [];
  const parentMap = new Array(nodes.length).fill(-1);
  nodes.forEach((n, idx) => {
    if (Array.isArray(n.children)) {
      for (const ch of n.children) {
        if (ch >= 0 && ch < nodes.length) parentMap[ch] = idx;
      }
    }
  });

  return {
    filePath,
    header: { magic, version, length },
    gltf,
    binBuffer,
    nodes,
    meshes: gltf.meshes || [],
    materials: gltf.materials || [],
    parentMap
  };
}

function asGltf(parsedOrGltf) {
  return parsedOrGltf && parsedOrGltf.gltf ? parsedOrGltf.gltf : parsedOrGltf;
}

function findNodes(parsedOrGltf, regex) {
  const gltf = asGltf(parsedOrGltf);
  const nodes = gltf.nodes || [];
  const re = regex instanceof RegExp ? regex : new RegExp(regex);
  const out = [];
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    const name = n.name || '';
    if (re.test(name)) {
      out.push({
        index: i,
        name,
        node: n,
        parentIndex: parsedOrGltf.parentMap ? parsedOrGltf.parentMap[i] : -1
      });
    }
  }
  return out;
}

function getSubtree(parsedOrGltf, rootNameOrRegex) {
  const gltf = asGltf(parsedOrGltf);
  const nodes = gltf.nodes || [];
  const re = rootNameOrRegex instanceof RegExp
    ? rootNameOrRegex
    : new RegExp(`^${String(rootNameOrRegex).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);

  const roots = [];
  for (let i = 0; i < nodes.length; i++) {
    if (re.test(nodes[i].name || '')) roots.push(i);
  }
  const visited = new Set();
  const out = [];
  const walk = (idx) => {
    if (visited.has(idx) || idx < 0 || idx >= nodes.length) return;
    visited.add(idx);
    const n = nodes[idx];
    out.push({ index: idx, name: n.name || '', node: n });
    if (Array.isArray(n.children)) {
      for (const ch of n.children) walk(ch);
    }
  };
  for (const r of roots) walk(r);
  return out;
}

function listMaterials(parsedOrGltf) {
  const gltf = asGltf(parsedOrGltf);
  return (gltf.materials || []).map((m) => m.name || '');
}

// Column-major 4x4 matrix helpers (matching glTF 2.0 spec)
function mat4Identity() {
  return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
}

function mat4Mul(a, b) {
  const out = new Array(16);
  for (let col = 0; col < 4; col++) {
    const b0 = b[col * 4], b1 = b[col * 4 + 1], b2 = b[col * 4 + 2], b3 = b[col * 4 + 3];
    out[col * 4]     = a[0] * b0 + a[4] * b1 + a[8]  * b2 + a[12] * b3;
    out[col * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9]  * b2 + a[13] * b3;
    out[col * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
    out[col * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
  }
  return out;
}

function nodeLocalMatrix(node) {
  if (Array.isArray(node.matrix) && node.matrix.length === 16) {
    return node.matrix.slice();
  }
  const t = node.translation || [0, 0, 0];
  const r = node.rotation || [0, 0, 0, 1];
  const s = node.scale || [1, 1, 1];
  const [x, y, z, w] = r;
  const x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2;
  const yy = y * y2, yz = y * z2, zz = z * z2;
  const wx = w * x2, wy = w * y2, wz = w * z2;

  return [
    (1 - (yy + zz)) * s[0], (xy + wz) * s[0], (xz - wy) * s[0], 0,
    (xy - wz) * s[1], (1 - (xx + zz)) * s[1], (yz + wx) * s[1], 0,
    (xz + wy) * s[2], (yz - wx) * s[2], (1 - (xx + yy)) * s[2], 0,
    t[0], t[1], t[2], 1
  ];
}

function transformPoint(m, p) {
  return [
    m[0] * p[0] + m[4] * p[1] + m[8]  * p[2] + m[12],
    m[1] * p[0] + m[5] * p[1] + m[9]  * p[2] + m[13],
    m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]
  ];
}

function computeWorldMatrices(parsed) {
  const nodes = parsed.nodes;
  const world = new Array(nodes.length);
  const calc = (idx) => {
    if (world[idx]) return world[idx];
    const local = nodeLocalMatrix(nodes[idx]);
    const parent = parsed.parentMap[idx];
    world[idx] = parent >= 0 ? mat4Mul(calc(parent), local) : local;
    return world[idx];
  };
  for (let i = 0; i < nodes.length; i++) calc(i);
  return world;
}

function readAccessor(parsed, accessorIndex) {
  const gltf = parsed.gltf;
  const acc = (gltf.accessors || [])[accessorIndex];
  if (!acc) throw new Error(`Missing accessor ${accessorIndex}`);
  const count = acc.count || 0;
  const numComp = TYPE_COUNT[acc.type];
  const compSize = COMPONENT_SIZE[acc.componentType];
  if (!numComp || !compSize) throw new Error(`Unsupported accessor type ${acc.type}/${acc.componentType}`);
  if (acc.bufferView == null) return { acc, values: null, count, numComp };

  const bv = (gltf.bufferViews || [])[acc.bufferView];
  if (!bv) throw new Error(`Missing bufferView ${acc.bufferView}`);
  if (!parsed.binBuffer) throw new Error('Missing BIN chunk for accessor');

  const byteOffset = (bv.byteOffset || 0) + (acc.byteOffset || 0);
  const stride = bv.byteStride || (numComp * compSize);
  const values = new Float64Array(count * numComp);

  for (let i = 0; i < count; i++) {
    const base = byteOffset + i * stride;
    for (let c = 0; c < numComp; c++) {
      const p = base + c * compSize;
      if (p + compSize > parsed.binBuffer.length) {
        throw new Error(`Accessor ${accessorIndex} out of BIN buffer bounds`);
      }
      let v = 0;
      switch (acc.componentType) {
        case 5120: v = parsed.binBuffer.readInt8(p); break;
        case 5121: v = parsed.binBuffer.readUInt8(p); break;
        case 5122: v = parsed.binBuffer.readInt16LE(p); break;
        case 5123: v = parsed.binBuffer.readUInt16LE(p); break;
        case 5125: v = parsed.binBuffer.readUInt32LE(p); break;
        case 5126: v = parsed.binBuffer.readFloatLE(p); break;
      }
      values[i * numComp + c] = v;
    }
  }
  return { acc, values, count, numComp };
}

function getMeshWorldBounds(parsed, nodeNameOrIndex) {
  const nodes = parsed.nodes;
  let rootIdx = -1;
  if (typeof nodeNameOrIndex === 'number') {
    rootIdx = nodeNameOrIndex;
  } else {
    const re = nodeNameOrIndex instanceof RegExp
      ? nodeNameOrIndex
      : new RegExp(`^${String(nodeNameOrIndex).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);
    rootIdx = nodes.findIndex((n) => re.test(n.name || ''));
  }
  if (rootIdx < 0 || rootIdx >= nodes.length) return null;

  const world = computeWorldMatrices(parsed);
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  let nodeCount = 0;
  let meshCount = 0;
  let vertexCount = 0;

  const stack = [rootIdx];
  const seen = new Set();
  while (stack.length) {
    const idx = stack.pop();
    if (seen.has(idx)) continue;
    seen.add(idx);
    nodeCount++;
    const n = nodes[idx];
    if (Array.isArray(n.children)) {
      for (const ch of n.children) stack.push(ch);
    }
    if (n.mesh != null) {
      const mesh = parsed.meshes[n.mesh];
      if (!mesh) continue;
      meshCount++;
      const wm = world[idx];
      for (const prim of (mesh.primitives || [])) {
        if (prim.attributes && prim.attributes.POSITION != null) {
          const { values, count } = readAccessor(parsed, prim.attributes.POSITION);
          if (values) {
            vertexCount += count;
            for (let i = 0; i < count; i++) {
              const wp = transformPoint(wm, [values[i * 3], values[i * 3 + 1], values[i * 3 + 2]]);
              for (let k = 0; k < 3; k++) {
                if (wp[k] < min[k]) min[k] = wp[k];
                if (wp[k] > max[k]) max[k] = wp[k];
              }
            }
          }
        }
      }
    }
  }

  if (vertexCount === 0) return null;
  return {
    min,
    max,
    center: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2],
    size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]],
    nodeCount,
    meshCount,
    vertexCount
  };
}

function hasAnimationOrPivot(parsed, nodeNameOrRegex) {
  const matches = findNodes(parsed, nodeNameOrRegex);
  if (!matches.length) return { found: false, hasPivot: false, details: [] };
  const anims = parsed.gltf.animations || [];
  const animatedNodes = new Set();
  for (const a of anims) {
    for (const ch of (a.channels || [])) {
      if (ch.target && ch.target.node != null) animatedNodes.add(ch.target.node);
    }
  }

  const world = computeWorldMatrices(parsed);
  const details = matches.map((m) => {
    const n = m.node;
    const t = n.translation || (Array.isArray(n.matrix) ? [n.matrix[12], n.matrix[13], n.matrix[14]] : [0, 0, 0]);
    const hasLocalTranslation = Math.hypot(t[0], t[1], t[2]) > 1e-4;
    const wm = world[m.index];
    const worldOrigin = [wm[12], wm[13], wm[14]];
    const bounds = getMeshWorldBounds(parsed, m.index);
    const hasAnim = animatedNodes.has(m.index);
    return {
      index: m.index,
      name: m.name,
      translation: t,
      worldOrigin,
      hasLocalTranslation,
      hasAnimationChannel: hasAnim,
      bounds
    };
  });

  return {
    found: true,
    hasPivot: details.some((d) => d.hasLocalTranslation || d.hasAnimationChannel),
    details
  };
}

function validateBuffers(parsed) {
  const errors = [];
  let totalVerts = 0;
  let totalPrimitives = 0;

  for (let mi = 0; mi < parsed.meshes.length; mi++) {
    const mesh = parsed.meshes[mi];
    for (let pi = 0; pi < (mesh.primitives || []).length; pi++) {
      totalPrimitives++;
      const prim = mesh.primitives[pi];
      const posIdx = prim.attributes && prim.attributes.POSITION;
      if (posIdx == null) {
        errors.push(`Mesh ${mi} (${mesh.name || ''}) prim ${pi} missing POSITION`);
        continue;
      }
      const pos = readAccessor(parsed, posIdx);
      if (!pos.values || pos.count === 0) {
        errors.push(`Mesh ${mi} (${mesh.name || ''}) prim ${pi} has 0 vertices`);
        continue;
      }
      totalVerts += pos.count;
      for (let i = 0; i < pos.values.length; i++) {
        if (!Number.isFinite(pos.values[i])) {
          errors.push(`Mesh ${mi} (${mesh.name || ''}) prim ${pi} has non-finite POSITION at float ${i}`);
          break;
        }
      }
      if (prim.indices != null) {
        const ind = readAccessor(parsed, prim.indices);
        if (ind.values) {
          for (let i = 0; i < ind.values.length; i++) {
            const v = ind.values[i];
            if (!Number.isInteger(v) || v < 0 || v >= pos.count) {
              errors.push(`Mesh ${mi} (${mesh.name || ''}) prim ${pi} index ${v} out of bounds [0,${pos.count})`);
              break;
            }
          }
        }
      }
    }
  }

  return { ok: errors.length === 0, errors, totalVerts, totalPrimitives };
}

module.exports = {
  parseGlb,
  findNodes,
  getSubtree,
  listMaterials,
  getMeshWorldBounds,
  hasAnimationOrPivot,
  validateBuffers,
  computeWorldMatrices
};
