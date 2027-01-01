import * as THREE from "three";

// Locally packaged CC0 photographs. See public/assets/textures/CREDITS.md.
export function makeSurfaces(aniso: number) {
  const manager = new THREE.LoadingManager();
  const ready = new Promise<void>((resolve, reject) => {
    manager.onLoad = resolve;
    manager.onError = (url) => reject(new Error("Could not load " + url));
  });
  const loader = new THREE.TextureLoader(manager);
  function tile(name: string) {
    const texture = loader.load("/assets/textures/" + name);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = Math.min(8, aniso);
    return texture;
  }
  const sky = tile("clouds.webp");
  sky.wrapT = THREE.ClampToEdgeWrapping;
  return {
    sky,
    rock: tile("aerial_rocks_02.jpg"),
    grass: tile("leafy_grass.jpg"),
    heath: tile("aerial_grass_rock.jpg"),
    sand: tile("aerial_beach_01.jpg"),
    asphalt: tile("aerial_asphalt_01.jpg"),
    concrete: tile("concrete_pavement_02.jpg"),
    ready,
  };
}
export type Surfaces = ReturnType<typeof makeSurfaces>;
