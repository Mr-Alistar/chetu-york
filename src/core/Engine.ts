// src/core/Engine.ts
import * as THREE from "three";

/** Encapsula el renderer, la escena, las luces y el bucle de render. */
/** Desplazamiento fijo del sol respecto al punto que está iluminando/siguiendo. */
const SUN_OFFSET = new THREE.Vector3(80, 120, 40);

export class Engine {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly renderer: THREE.WebGLRenderer;

  private readonly sunLight: THREE.DirectionalLight;
  private animationHandle: number | null = null;
  private lastFrameTime = performance.now();

  constructor(container: HTMLElement) {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xcfe8f5);
    this.scene.fog = new THREE.Fog(0xcfe8f5, 120, 420);

    this.camera = new THREE.PerspectiveCamera(
      55,
      window.innerWidth / window.innerHeight,
      0.1,
      1000,
    );

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    // PCF (no "soft") es notablemente más barato que PCFSoftShadowMap y,
    // con el estilo low-poly, la diferencia de calidad es mínima.
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    container.appendChild(this.renderer.domElement);

    this.sunLight = this.addLights();

    window.addEventListener("resize", this.handleResize);
  }

  private addLights(): THREE.DirectionalLight {
    const hemisphereLight = new THREE.HemisphereLight(0xffffff, 0xcfe0c8, 0.9);
    this.scene.add(hemisphereLight);

    const sunLight = new THREE.DirectionalLight(0xfff4e0, 1.1);
    sunLight.position.copy(SUN_OFFSET);
    sunLight.castShadow = true;
    // Un mapa de sombras más chico, pero que sigue al jugador (ver
    // `followShadowTarget`), se ve igual de bien cerca de él y cuesta
    // mucho menos que uno grande y fijo cubriendo todo el mapa.
    sunLight.shadow.mapSize.set(1024, 1024);
    sunLight.shadow.camera.left = -90;
    sunLight.shadow.camera.right = 90;
    sunLight.shadow.camera.top = 90;
    sunLight.shadow.camera.bottom = -90;
    sunLight.shadow.camera.far = 400;
    this.scene.add(sunLight);
    this.scene.add(sunLight.target);
    return sunLight;
  }

  /** Mueve el sol (y su cámara de sombras) para que siga centrado en el jugador. */
  followShadowTarget(x: number, z: number): void {
    this.sunLight.target.position.set(x, 0, z);
    this.sunLight.position.set(x + SUN_OFFSET.x, SUN_OFFSET.y, z + SUN_OFFSET.z);
  }

  private readonly handleResize = (): void => {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  };

  /** Inicia el bucle principal, invocando `onTick` con el delta en segundos. */
  start(onTick: (deltaSeconds: number) => void): void {
    const loop = (): void => {
      const now = performance.now();
      const deltaSeconds = Math.min((now - this.lastFrameTime) / 1000, 0.1);
      this.lastFrameTime = now;

      onTick(deltaSeconds);
      this.renderer.render(this.scene, this.camera);

      this.animationHandle = requestAnimationFrame(loop);
    };
    this.animationHandle = requestAnimationFrame(loop);
  }

  dispose(): void {
    if (this.animationHandle !== null) {
      cancelAnimationFrame(this.animationHandle);
    }
    window.removeEventListener("resize", this.handleResize);
    this.renderer.dispose();
  }
}
