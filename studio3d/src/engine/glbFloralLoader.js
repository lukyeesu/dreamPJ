import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const LEAF_NAME_PATTERN = /(leaf|leaves|foliage|stem|green|branch|stalk|twig|fern|eucalyptus|ruscus)/i;

const TEXTURE_SLOTS = [
  'map',
  'alphaMap',
  'aoMap',
  'bumpMap',
  'clearcoatMap',
  'clearcoatNormalMap',
  'clearcoatRoughnessMap',
  'displacementMap',
  'emissiveMap',
  'envMap',
  'iridescenceMap',
  'iridescenceThicknessMap',
  'lightMap',
  'metalnessMap',
  'normalMap',
  'roughnessMap',
  'sheenColorMap',
  'sheenRoughnessMap',
  'specularColorMap',
  'specularIntensityMap',
  'thicknessMap',
  'transmissionMap',
];

function isLeafMatch(mesh, material) {
  const names = [
    mesh?.name || '',
    mesh?.parent?.name || '',
    material?.name || '',
  ];
  return names.some((n) => LEAF_NAME_PATTERN.test(n));
}

function classifyAndCloneMaterials(root) {
  const petalMaterials = [];
  const leafMaterials = [];
  const petalSet = new Set();
  const leafSet = new Set();
  const clonedMaterialMap = new Map();

  const cloneMaterialOnce = (mat, bucketKey) => {
    if (!mat || !mat.isMaterial) return mat;
    const cacheKey = `${mat.uuid}_${bucketKey}`;
    if (clonedMaterialMap.has(cacheKey)) {
      return clonedMaterialMap.get(cacheKey);
    }
    const cloned = mat.clone();
    clonedMaterialMap.set(cacheKey, cloned);
    return cloned;
  };

  root.traverse((obj) => {
    if (!obj.isMesh) return;

    obj.castShadow = true;
    obj.receiveShadow = true;

    if (obj.geometry && typeof obj.geometry.clone === 'function') {
      obj.geometry = obj.geometry.clone();
    }

    if (Array.isArray(obj.material)) {
      obj.material = obj.material.map((mat) => {
        const isLeaf = isLeafMatch(obj, mat);
        const cloned = cloneMaterialOnce(mat, isLeaf ? 'leaf' : 'petal');
        if (cloned && cloned.color) {
          if (isLeaf && !leafSet.has(cloned)) {
            leafSet.add(cloned);
            leafMaterials.push(cloned);
          } else if (!isLeaf && !petalSet.has(cloned)) {
            petalSet.add(cloned);
            petalMaterials.push(cloned);
          }
        }
        return cloned;
      });
    } else if (obj.material) {
      const isLeaf = isLeafMatch(obj, obj.material);
      const cloned = cloneMaterialOnce(obj.material, isLeaf ? 'leaf' : 'petal');
      obj.material = cloned;
      if (cloned && cloned.color) {
        if (isLeaf && !leafSet.has(cloned)) {
          leafSet.add(cloned);
          leafMaterials.push(cloned);
        } else if (!isLeaf && !petalSet.has(cloned)) {
          petalSet.add(cloned);
          petalMaterials.push(cloned);
        }
      }
    }
  });

  return { petalMaterials, leafMaterials };
}

/**
 * Loads a GLB/GLTF floral asset and returns a cloned THREE.Group with
 * pre-classified `petalMaterials[]` and `leafMaterials[]` arrays ready for recoloring.
 */
export function loadRecolorableGlb(url) {
  if (!url || typeof url !== 'string') {
    return Promise.reject(new Error('Invalid GLB URL'));
  }

  const loader = new GLTFLoader();

  return new Promise((resolve, reject) => {
    loader.load(
      url,
      (gltf) => {
        try {
          const sourceScene = gltf?.scene || gltf?.scenes?.[0];
          if (!sourceScene) {
            reject(new Error('GLB file contains no scene'));
            return;
          }

          const group = new THREE.Group();
          group.name = sourceScene.name || 'RecolorableGlbFloral';

          const clonedScene = sourceScene.clone(true);
          group.add(clonedScene);

          const { petalMaterials, leafMaterials } = classifyAndCloneMaterials(group);

          group.petalMaterials = petalMaterials;
          group.leafMaterials = leafMaterials;
          group.userData = {
            ...group.userData,
            sourceUrl: url,
            petalMaterials,
            leafMaterials,
          };

          // Dispose original loader scene's uncloned geometries/materials if distinct
          // (keep textures alive since cloned materials share references to loaded textures)
          sourceScene.traverse((node) => {
            if (!node.isMesh) return;
            if (node.geometry && typeof node.geometry.dispose === 'function') {
              node.geometry.dispose();
            }
            const mats = Array.isArray(node.material) ? node.material : [node.material];
            for (let i = 0; i < mats.length; i += 1) {
              if (mats[i] && typeof mats[i].dispose === 'function') {
                mats[i].dispose();
              }
            }
          });

          resolve(group);
        } catch (err) {
          reject(err);
        }
      },
      undefined,
      (error) => {
        reject(error instanceof Error ? error : new Error('Failed to load GLB model'));
      }
    );
  });
}

/**
 * Cleanly recolors petal and leaf materials on a loaded GLB floral group
 * without overwriting texture maps, normal maps, or PBR roughness/metalness.
 */
export function applyColorsToGlb(loaded, { primaryColor, leafColor } = {}) {
  if (!loaded) return;

  const petalMaterials =
    loaded.petalMaterials || loaded.userData?.petalMaterials || [];
  const leafMaterials =
    loaded.leafMaterials || loaded.userData?.leafMaterials || [];

  if (primaryColor && petalMaterials.length > 0) {
    try {
      const petalCol = new THREE.Color(primaryColor);
      for (let i = 0; i < petalMaterials.length; i += 1) {
        const mat = petalMaterials[i];
        if (mat && mat.color) {
          mat.color.copy(petalCol);
        }
      }
    } catch {
      // Ignore invalid color strings gracefully
    }
  }

  if (leafColor && leafMaterials.length > 0) {
    try {
      const leafCol = new THREE.Color(leafColor);
      for (let i = 0; i < leafMaterials.length; i += 1) {
        const mat = leafMaterials[i];
        if (mat && mat.color) {
          mat.color.copy(leafCol);
        }
      }
    } catch {
      // Ignore invalid color strings gracefully
    }
  }
}

function disposeMaterialAndTextures(mat, disposedMaterials, disposedTextures) {
  if (!mat || disposedMaterials.has(mat)) return;
  disposedMaterials.add(mat);

  for (let i = 0; i < TEXTURE_SLOTS.length; i += 1) {
    const tex = mat[TEXTURE_SLOTS[i]];
    if (tex && tex.isTexture && !disposedTextures.has(tex)) {
      disposedTextures.add(tex);
      tex.dispose();
    }
  }

  // Catch any custom/non-standard texture references attached to the material
  for (const key of Object.keys(mat)) {
    const val = mat[key];
    if (val && val.isTexture && !disposedTextures.has(val)) {
      disposedTextures.add(val);
      val.dispose();
    }
  }

  if (typeof mat.dispose === 'function') {
    mat.dispose();
  }
}

/**
 * Recursively disposes all geometries, materials, and textures under a Three.js Object3D
 * to prevent WebGL memory leaks on iPhone/iPad Safari and desktop browsers.
 */
export function disposeObject3D(root) {
  if (!root) return;
  const target = root.isObject3D ? root : root.group?.isObject3D ? root.group : null;
  if (!target) return;

  const disposedGeometries = new Set();
  const disposedMaterials = new Set();
  const disposedTextures = new Set();

  target.traverse((node) => {
    if (node.geometry && !disposedGeometries.has(node.geometry)) {
      disposedGeometries.add(node.geometry);
      if (typeof node.geometry.dispose === 'function') {
        node.geometry.dispose();
      }
    }

    if (node.material) {
      if (Array.isArray(node.material)) {
        for (let i = 0; i < node.material.length; i += 1) {
          disposeMaterialAndTextures(
            node.material[i],
            disposedMaterials,
            disposedTextures
          );
        }
      } else {
        disposeMaterialAndTextures(
          node.material,
          disposedMaterials,
          disposedTextures
        );
      }
    }
  });

  if (Array.isArray(target.petalMaterials)) target.petalMaterials.length = 0;
  if (Array.isArray(target.leafMaterials)) target.leafMaterials.length = 0;
}
