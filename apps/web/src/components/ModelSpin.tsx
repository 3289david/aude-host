"use client";
import { useEffect, useRef, useState } from "react";

/**
 * Meshy 로 만든 3D 모델을 영상처럼 천천히 돌려 보여 준다. 손가락 · 마우스로 돌려 볼 수도 있다.
 * 화면에 보일 때만 불러오고 돌린다 (휴대폰 배터리 아끼기). 불러오기 전에는 poster 사진.
 */
export function ModelSpin({ src, poster, className = "", speed = 0.35 }: { src: string; poster?: string; className?: string; speed?: number }) {
  const host = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let disposed = false, visible = false, started = false, frame = 0;
    let cleanup = () => {};

    const start = async () => {
      started = true;
      const THREE = await import("three");
      const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js");
      const { OrbitControls } = await import("three/examples/jsm/controls/OrbitControls.js");
      if (disposed) return;

      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      el.appendChild(renderer.domElement);
      renderer.domElement.style.cssText = "position:absolute;inset:0;width:100%;height:100%;touch-action:pan-y";

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(32, 1, 0.01, 100);
      scene.add(new THREE.HemisphereLight(0xffffff, 0x221a33, 1.6));
      const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(3, 5, 4); scene.add(sun);
      const rim = new THREE.DirectionalLight(0x9b7bff, 1.4); rim.position.set(-4, 2, -3); scene.add(rim);

      const controls = new OrbitControls(camera, renderer.domElement);
      controls.enableZoom = false; controls.enablePan = false; controls.enableDamping = true;
      controls.autoRotate = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      controls.autoRotateSpeed = speed * 4;

      const size = () => {
        const w = el.clientWidth || 1, h = el.clientHeight || 1;
        renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
      };
      size();
      const ro = new ResizeObserver(size); ro.observe(el);

      new GLTFLoader().load(src, (g) => {
        if (disposed) return;
        const obj = g.scene;
        const box = new THREE.Box3().setFromObject(obj);
        const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
        obj.position.sub(c);
        scene.add(obj);
        const r = Math.max(s.x, s.y, s.z);
        camera.position.set(r * 1.25, r * 0.75, r * 1.25);
        controls.target.set(0, 0, 0); controls.update();
        setReady(true);
      });

      const loop = () => {
        frame = requestAnimationFrame(loop);
        if (!visible) return;
        controls.update(); renderer.render(scene, camera);
      };
      loop();
      cleanup = () => { cancelAnimationFrame(frame); ro.disconnect(); controls.dispose(); renderer.dispose(); renderer.domElement.remove(); };
    };

    const io = new IntersectionObserver(([e]) => {
      visible = !!e?.isIntersecting;
      if (visible && !started) void start();
    }, { rootMargin: "200px" });
    io.observe(el);
    return () => { disposed = true; io.disconnect(); cleanup(); };
  }, [src, speed]);

  return (
    <div ref={host} className={`relative ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {poster && <img loading="lazy" decoding="async" src={poster} alt="" className={`absolute inset-0 h-full w-full object-contain transition-opacity duration-700 [mask-image:radial-gradient(closest-side,#000_72%,transparent)] ${ready ? "opacity-0" : "opacity-100"}`} />}
    </div>
  );
}
