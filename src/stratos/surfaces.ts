import * as THREE from "three";

import skyUrl from "./assets/textures/clouds.webp?url";
import rockUrl from "./assets/textures/aerial_rocks_02.jpg?url";
import grassUrl from "./assets/textures/leafy_grass.jpg?url";
import heathUrl from "./assets/textures/aerial_grass_rock.jpg?url";
import sandUrl from "./assets/textures/aerial_beach_01.jpg?url";
import asphaltUrl from "./assets/textures/aerial_asphalt_01.jpg?url";
import concreteUrl from "./assets/textures/concrete_pavement_02.jpg?url";

// Locally packaged CC0 photographs. See assets/textures/CREDITS.md.
export function makeSurfaces(aniso: number) {
  const manager = new THREE.LoadingManager();
  const ready = new Promise<void>((resolve, reject) => {
    manager.onLoad = resolve;
    manager.onError = (url) => reject(new Error(`Could not load texture ${url.split("/").pop()}.`));
  });
  const loader = new THREE.TextureLoader(manager);
  function tile(url: string) {
    const texture = loader.load(url);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = Math.min(8, aniso);
    return texture;
  }
  const sky = tile(skyUrl);
  sky.wrapT = THREE.ClampToEdgeWrapping;
  return {
    sky,
    rock: tile(rockUrl),
    grass: tile(grassUrl),
    heath: tile(heathUrl),
    sand: tile(sandUrl),
    asphalt: tile(asphaltUrl),
    concrete: tile(concreteUrl),
    ready,
  };
}
export type Surfaces = ReturnType<typeof makeSurfaces>;
