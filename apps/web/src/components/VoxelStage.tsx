"use client";
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { buildPreset, vkey, PALETTE, BOUNDS, type Preset } from "@/lib/voxels";

type Api = { reset: () => void; save: () => void };
const hash = (x: number, y: number, z: number) => { const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453; return s - Math.floor(s); };
const hex = (n: number) => "#" + n.toString(16).padStart(6, "0");

export function VoxelStage({ preset = "island", seed = 1, interactive = false, className = "" }: { preset?: Preset; seed?: number; interactive?: boolean; className?: string }) {
  const host = useRef<HTMLDivElement>(null);
  const api = useRef<Api | null>(null);
  const colorRef = useRef(PALETTE[0]);
  const toolRef = useRef<"add" | "remove">("add");
  const [color, setColor] = useState(PALETTE[0]);
  const [tool, setTool] = useState<"add" | "remove">("add");
  const [failed, setFailed] = useState(false);
  const [count, setCount] = useState(0);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: interactive }); } catch { setFailed(true); return; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    const cv = renderer.domElement;
    cv.style.cssText = "display:block;width:100%;height:100%;touch-action:none";
    el.appendChild(cv);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 300);
    camera.position.set(27, 20, 27);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x4a4a60, 1.15));
    const sun = new THREE.DirectionalLight(0xffffff, 2.3); sun.position.set(14, 26, 9); scene.add(sun);
    const fill = new THREE.DirectionalLight(0x8ea8ff, 0.7); fill.position.set(-16, 8, -12); scene.add(fill);

    const CAP = 16000;
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.MeshLambertMaterial();
    const mesh = new THREE.InstancedMesh(geo, mat, CAP);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.setColorAt(0, new THREE.Color());
    scene.add(mesh);

    const ghost = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.04, 1.04, 1.04)), new THREE.LineBasicMaterial({ color: 0xffffff }));
    ghost.visible = false; scene.add(ghost);

    let vox = buildPreset(preset, seed);
    let keys: string[] = [];
    const m4 = new THREE.Matrix4(), col = new THREE.Color();
    const rebuild = () => {
      keys = [...vox.keys()];
      keys.forEach((k, i) => {
        const [x, y, z] = k.split(",").map(Number);
        m4.setPosition(x, y, z); mesh.setMatrixAt(i, m4);
        col.setHex(vox.get(k)!).multiplyScalar(0.92 + hash(x, y, z) * 0.14); mesh.setColorAt(i, col);
      });
      mesh.count = keys.length;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
      setCount(keys.length);
    };
    rebuild();

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const controls = new OrbitControls(camera, cv);
    controls.enableDamping = true; controls.enablePan = false; controls.enableZoom = false;
    controls.target.set(0, preset === "island" ? -1 : 3, 0);
    controls.maxPolarAngle = Math.PI * 0.6;
    controls.autoRotate = !reduce; controls.autoRotateSpeed = interactive ? 1.0 : 1.6;
    controls.enabled = interactive;
    if (interactive) controls.addEventListener("start", () => { controls.autoRotate = false; });
    camera.lookAt(controls.target);

    const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
    const pick = (e: PointerEvent) => {
      const r = cv.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      const h = ray.intersectObject(mesh, false)[0];
      if (!h || h.instanceId == null || !h.face) return null;
      const [x, y, z] = keys[h.instanceId].split(",").map(Number);
      return { x, y, z, nx: Math.round(h.face.normal.x), ny: Math.round(h.face.normal.y), nz: Math.round(h.face.normal.z) };
    };
    let down: [number, number] | null = null;
    const onMove = (e: PointerEvent) => {
      if (down) { ghost.visible = false; return; }
      const p = pick(e);
      if (!p) { ghost.visible = false; return; }
      const add = toolRef.current === "add" && !e.shiftKey;
      ghost.position.set(add ? p.x + p.nx : p.x, add ? p.y + p.ny : p.y, add ? p.z + p.nz : p.z);
      ghost.visible = true;
    };
    const onDown = (e: PointerEvent) => { down = [e.clientX, e.clientY]; };
    const onUp = (e: PointerEvent) => {
      const d = down; down = null;
      if (!d || Math.hypot(e.clientX - d[0], e.clientY - d[1]) > 5 || e.button !== 0) return;
      const p = pick(e);
      if (!p) return;
      if (toolRef.current === "remove" || e.shiftKey) { vox.delete(vkey(p.x, p.y, p.z)); rebuild(); return; }
      const x = p.x + p.nx, y = p.y + p.ny, z = p.z + p.nz;
      if (Math.abs(x) > BOUNDS.x || Math.abs(z) > BOUNDS.z || y < BOUNDS.ymin || y > BOUNDS.ymax || vox.size >= CAP - 1) return;
      vox.set(vkey(x, y, z), colorRef.current); rebuild();
    };
    if (interactive) { cv.addEventListener("pointermove", onMove); cv.addEventListener("pointerdown", onDown); cv.addEventListener("pointerup", onUp); cv.addEventListener("pointerleave", () => { ghost.visible = false; }); }

    const resize = () => {
      const w = el.clientWidth, h = el.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(resize); ro.observe(el); resize();
    let visible = true;
    const io = new IntersectionObserver(([en]) => { visible = en.isIntersecting; }); io.observe(el);
    let raf = 0;
    const tick = () => { raf = requestAnimationFrame(tick); if (!visible) return; controls.update(); renderer.render(scene, camera); };
    tick();

    api.current = {
      reset: () => { vox = buildPreset(preset, seed); rebuild(); },
      save: () => { renderer.render(scene, camera); const a = document.createElement("a"); a.href = cv.toDataURL("image/png"); a.download = "aude-voxel.png"; a.click(); },
    };
    return () => {
      cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); controls.dispose();
      geo.dispose(); mat.dispose(); mesh.dispose(); renderer.dispose();
      if (cv.parentNode === el) el.removeChild(cv);
      api.current = null;
    };
  }, [preset, seed, interactive]);

  return (
    <div className={`relative ${className}`}>
      <div ref={host} className="absolute inset-0" />
      {failed && <div className="absolute inset-0 flex items-center justify-center text-sm text-white/60">WebGL을 사용할 수 없습니다.</div>}
      {interactive && (
        <div className="absolute inset-x-0 bottom-3 flex justify-center px-2">
          <div className="flex flex-wrap items-center justify-center gap-1.5 rounded-full border border-white/15 bg-black/60 px-3 py-2 backdrop-blur">
            {PALETTE.map((c) => (
              <button key={c} aria-label={hex(c)} onClick={() => { colorRef.current = c; setColor(c); toolRef.current = "add"; setTool("add"); }}
                className={`h-5 w-5 rounded-full border ${color === c && tool === "add" ? "border-white ring-2 ring-white/40" : "border-white/20"}`} style={{ background: hex(c) }} />
            ))}
            <span className="mx-1 h-4 w-px bg-white/20" />
            <button onClick={() => { toolRef.current = "remove"; setTool("remove"); }} className={`rounded-full px-2.5 py-1 text-xs ${tool === "remove" ? "bg-white text-black" : "text-white/70 hover:text-white"}`}>지우개</button>
            <button onClick={() => api.current?.reset()} className="rounded-full px-2.5 py-1 text-xs text-white/70 hover:text-white">처음으로</button>
            <button onClick={() => api.current?.save()} className="rounded-full px-2.5 py-1 text-xs text-white/70 hover:text-white">PNG</button>
            <span className="pl-1 font-mono text-[11px] text-white/50">{count.toLocaleString()}</span>
          </div>
        </div>
      )}
    </div>
  );
}
