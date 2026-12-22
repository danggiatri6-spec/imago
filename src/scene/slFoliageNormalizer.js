import * as THREE from 'three';

/**
 * SL Mesh 树规范化配置
 * @typedef {Object} SLTreeNormalizeOptions
 * @property {boolean} [isLegacyDAE=false] - 是否来自传统 COLLADA (.dae)
 * @property {number} [alphaCutoff=0.45] - 默认 Alpha Mask 阈值 (略低于 0.5 防远景 Mipmap 变秃)
 * @property {boolean} [enableAlphaToCoverage=true] - WebGL2 MSAA 下柔化硬切边缘
 * @property {boolean} [flipNormalY=false] - 传统法线贴图 Y 轴翻转开关 (DirectX vs OpenGL)
 * @property {boolean} [assembleLOD=true] - 是否自动将同级 _MED/_LOW/_LOWEST 组装为 THREE.LOD
 * @property {boolean} [castShadow=true] - 开启镂空阴影
 */

const SL_SUFFIX = {
  PHYS: /_PHYS$/i,
  MED: /_MED$/i,
  LOW: /_LOW$/i,
  LOWEST: /_LOWEST$/i,
};

/**
 * 判断材质是否为树叶/带透明通道的植物材质
 * @param {THREE.Material} mat
 * @returns {boolean}
 */
export function isFoliageMaterial(mat) {
  if (!mat) return false;
  if (mat.alphaMap || mat.transparent || (mat.alphaTest && mat.alphaTest > 0)) {
    return true;
  }
  const nameHint = `${mat.name || ''} ${mat.map?.name || ''}`;
  return /(leaf|leaves|foliage|branch|frond|blossom|flower|alpha|canopy)/i.test(nameHint);
}

/**
 * 规范化单个材质（保留原材质对象引用，不破坏 SL Face 索引）
 */
function normalizeMaterial(mat, options) {
  const {
    isLegacyDAE,
    alphaCutoff,
    enableAlphaToCoverage,
    flipNormalY,
  } = options;

  if (!mat.userData.slOriginal) {
    mat.userData.slOriginal = {
      transparent: mat.transparent,
      alphaTest: mat.alphaTest,
      depthWrite: mat.depthWrite,
      alphaToCoverage: Boolean(mat.alphaToCoverage),
      side: mat.side,
      roughness: mat.roughness,
      metalness: mat.metalness,
      normalScaleY: mat.normalScale ? mat.normalScale.y : 1,
    };
  }

  const foliage = isFoliageMaterial(mat);
  mat.userData.isSLFoliage = foliage;
  mat.userData.slAlphaToCoverage = enableAlphaToCoverage;

  if (foliage) {
    // 1. 强制默认走 SL 标准的 Alpha Masking，彻底解决前后透视穿帮
    mat.transparent = false;
    mat.alphaTest = alphaCutoff;
    mat.depthWrite = true;
    mat.alphaToCoverage = enableAlphaToCoverage;

    // 2. 双面策略：glTF PBR 尊重 doubleSided；老 DAE 默认 FrontSide 防重合背面闪烁
    if (!isLegacyDAE) {
      mat.side = THREE.DoubleSide;
    }
  }

  // 3. 传统 Blinn-Phong 转 PBR 防塑料反光
  if (isLegacyDAE && mat.isMeshStandardMaterial) {
    if (!mat.roughnessMap) mat.roughness = 0.85;
    if (!mat.metalnessMap) mat.metalness = 0.0;
  }

  // 4. 法线贴图 Y 轴兼容
  if (flipNormalY && mat.normalMap && mat.normalScale) {
    mat.normalScale.y = -Math.abs(mat.normalScale.y);
  }

  // 5. 贴图各向异性过滤，改善远景树叶清晰度
  if (mat.map) {
    mat.map.anisotropy = Math.max(mat.map.anisotropy || 1, 4);
  }

  mat.needsUpdate = true;
}

/**
 * 将同级节点中的 HIGH / _MED / _LOW / _LOWEST 组装为 THREE.LOD
 * 切换距离参考 SL 的包围盒半径估算规则 (RenderVolumeLODFactor ≈ 2.0)
 */
function tryAssembleSLLOD(root) {
  const lodGroups = new Map();

  [...root.children].forEach((child) => {
    if (SL_SUFFIX.PHYS.test(child.name)) return;

    let baseName = child.name;
    let level = 'HIGH';

    if (SL_SUFFIX.MED.test(child.name)) {
      baseName = child.name.replace(SL_SUFFIX.MED, '');
      level = 'MED';
    } else if (SL_SUFFIX.LOW.test(child.name)) {
      baseName = child.name.replace(SL_SUFFIX.LOW, '');
      level = 'LOW';
    } else if (SL_SUFFIX.LOWEST.test(child.name)) {
      baseName = child.name.replace(SL_SUFFIX.LOWEST, '');
      level = 'LOWEST';
    }

    if (!lodGroups.has(baseName)) {
      lodGroups.set(baseName, {});
    }
    lodGroups.get(baseName)[level] = child;
  });

  lodGroups.forEach((levels, baseName) => {
    const hasSubLOD = levels.MED || levels.LOW || levels.LOWEST;
    if (!levels.HIGH || !hasSubLOD) return;

    const box = new THREE.Box3().setFromObject(levels.HIGH);
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    const r = Math.max(sphere.radius, 1.0);

    const lod = new THREE.LOD();
    lod.name = `${baseName}_SL_LOD`;

    lod.addLevel(levels.HIGH, 0);
    if (levels.MED) lod.addLevel(levels.MED, r * 4.0);
    if (levels.LOW) lod.addLevel(levels.LOW, r * 16.0);
    if (levels.LOWEST) lod.addLevel(levels.LOWEST, r * 32.0);

    root.add(lod);
  });
}

/**
 * 主入口：规范化导入的 SL Mesh 树
 * @param {THREE.Object3D} root - Loader 返回的 scene / group
 * @param {SLTreeNormalizeOptions} [userOptions]
 * @returns {{ root: THREE.Object3D, physicsMeshes: THREE.Mesh[], faceSlots: THREE.Material[] }}
 */
export function normalizeSLMeshTree(root, userOptions = {}) {
  const options = {
    isLegacyDAE: false,
    alphaCutoff: 0.45,
    enableAlphaToCoverage: true,
    flipNormalY: false,
    assembleLOD: true,
    castShadow: true,
    ...userOptions,
  };

  const physicsMeshes = [];
  const faceSlots = [];
  const seenMaterials = new Set();

  root.traverse((obj) => {
    if (!obj.isMesh) return;

    // 1. 拦截物理碰撞网格：隐藏并归档，不参与渲染
    if (SL_SUFFIX.PHYS.test(obj.name)) {
      obj.visible = false;
      obj.castShadow = false;
      obj.receiveShadow = false;
      physicsMeshes.push(obj);
      return;
    }

    // 2. 开启阴影（Three.js 会在深度阶段自动读取 alphaTest 实现镂空树影）
    obj.castShadow = options.castShadow;
    obj.receiveShadow = true;

    // 3. 按 SL Face 顺序遍历材质槽（严禁合并破坏索引）
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    mats.forEach((mat) => {
      if (!mat || seenMaterials.has(mat)) return;
      seenMaterials.add(mat);
      normalizeMaterial(mat, options);
      faceSlots.push(mat);
    });
  });

  // 4. 可选：自动组装多级 LOD
  if (options.assembleLOD) {
    tryAssembleSLLOD(root);
  }

  root.userData.slPhysicsMeshes = physicsMeshes;
  root.userData.slFaceSlots = faceSlots;
  root.userData.isSLNormalizedTree = true;

  return { root, physicsMeshes, faceSlots };
}

/**
 * 获取 SL Face 摘要，供 imago 属性面板渲染 Face 0~7 列表
 */
export function getSLTreeFacesSummary(root) {
  const slots = root?.userData?.slFaceSlots || [];
  return slots.map((mat, index) => ({
    faceIndex: index,
    name: mat.name || `Face ${index}`,
    isFoliage: Boolean(mat.userData?.isSLFoliage),
    alphaMode: mat.transparent ? 'BLEND' : mat.alphaTest > 0 ? 'MASK' : 'NONE',
    alphaCutoff: mat.alphaTest || 0,
    doubleSided: mat.side === THREE.DoubleSide,
  }));
}

/**
 * 供 imago 材质/编辑面板调用：按 SL Face 索引实时修改渲染参数
 * @param {THREE.Object3D} root
 * @param {number} faceIndex - SL Face 索引 (0~7)
 * @param {{ alphaMode?: 'NONE' | 'MASK' | 'BLEND', alphaCutoff?: number, doubleSided?: boolean, flipNormalY?: boolean }} patch
 */
export function updateSLTreeFace(root, faceIndex, patch) {
  const slots = root?.userData?.slFaceSlots;
  if (!slots || !slots[faceIndex]) return;

  const mat = slots[faceIndex];

  if (patch.alphaMode === 'NONE') {
    mat.transparent = false;
    mat.alphaTest = 0;
    mat.depthWrite = true;
    mat.alphaToCoverage = false;
  } else if (patch.alphaMode === 'MASK') {
    mat.transparent = false;
    mat.alphaTest = patch.alphaCutoff ?? 0.45;
    mat.depthWrite = true;
    mat.alphaToCoverage = mat.userData?.slAlphaToCoverage !== false;
  } else if (patch.alphaMode === 'BLEND') {
    mat.transparent = true;
    mat.alphaTest = 0;
    mat.depthWrite = false;
    mat.alphaToCoverage = false;
  }

  if (typeof patch.alphaCutoff === 'number' && !mat.transparent) {
    mat.alphaTest = patch.alphaCutoff;
  }

  if (typeof patch.doubleSided === 'boolean') {
    mat.side = patch.doubleSided ? THREE.DoubleSide : THREE.FrontSide;
  }

  if (typeof patch.flipNormalY === 'boolean' && mat.normalScale) {
    mat.normalScale.y = patch.flipNormalY
      ? -Math.abs(mat.normalScale.y)
      : Math.abs(mat.normalScale.y);
  }

  mat.needsUpdate = true;
}

/**
 * 重置指定 Face 到导入时的原始材质参数
 */
export function resetSLTreeFace(root, faceIndex) {
  const slots = root?.userData?.slFaceSlots;
  const mat = slots?.[faceIndex];
  const orig = mat?.userData?.slOriginal;
  if (!mat || !orig) return;

  mat.transparent = orig.transparent;
  mat.alphaTest = orig.alphaTest;
  mat.depthWrite = orig.depthWrite;
  mat.alphaToCoverage = orig.alphaToCoverage;
  mat.side = orig.side;
  if (mat.isMeshStandardMaterial) {
    mat.roughness = orig.roughness;
    mat.metalness = orig.metalness;
  }
  if (mat.normalScale) {
    mat.normalScale.y = orig.normalScaleY;
  }
  mat.needsUpdate = true;
}
