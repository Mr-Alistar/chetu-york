// src/core/Engine.ts
import * as THREE from "three";

/** Encapsula el renderer, la escena, las luces y el bucle de render. */
export class Engine {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly renderer: THREE.WebGLRenderer;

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
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    this.addLights();

    window.addEventListener("resize", this.handleResize);
  }

  private addLights(): void {
    const hemisphereLight = new THREE.HemisphereLight(0xffffff, 0xcfe0c8, 0.9);
    this.scene.add(hemisphereLight);

    const sunLight = new THREE.DirectionalLight(0xfff4e0, 1.1);
    sunLight.position.set(80, 120, 40);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(2048, 2048);
    sunLight.shadow.camera.left = -200;
    sunLight.shadow.camera.right = 200;
    sunLight.shadow.camera.top = 200;
    sunLight.shadow.camera.bottom = -200;
    sunLight.shadow.camera.far = 500;
    this.scene.add(sunLight);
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
