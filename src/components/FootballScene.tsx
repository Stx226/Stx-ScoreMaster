import { Canvas, useFrame } from "@react-three/fiber";
import { Environment, Lightformer } from "@react-three/drei";
import { useEffect, useMemo, useRef, useState } from "react";
import { Color, DodecahedronGeometry, Group, Quaternion, SRGBColorSpace, Vector3 } from "three";

function Ball({ reduced }: { reduced: boolean }) {
  const group = useRef<Group>(null);
  const palette = useMemo(() => {
    const css = getComputedStyle(document.documentElement);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext("2d");
    const color = (token: string) => {
      if (!ctx) return new Color();
      ctx.fillStyle = css.getPropertyValue(token).trim();
      ctx.fillRect(0, 0, 1, 1);
      const pixels = ctx.getImageData(0, 0, 1, 1).data;
      return new Color().setRGB((pixels[0] ?? 0) / 255, (pixels[1] ?? 0) / 255, (pixels[2] ?? 0) / 255, SRGBColorSpace);
    };
    return { gold: color("--gold"), leather: color("--foreground"), seam: color("--background") };
  }, []);
  const panels = useMemo(() => {
    const geo = new DodecahedronGeometry(1);
    const position = geo.getAttribute("position");
    const unique = new Map<string, Vector3>();
    for (let i = 0; i < position.count; i++) {
      const v = new Vector3().fromBufferAttribute(position, i).normalize();
      unique.set(v.toArray().map(x => x.toFixed(3)).join(), v);
    }
    geo.dispose();
    return [...unique.values()];
  }, []);
  useFrame(({ pointer }, rawDelta) => {
    if (!group.current || reduced) return;
    const dt = Math.min(rawDelta, 0.05);
    group.current.rotation.y += dt * 0.22;
    group.current.rotation.x += (pointer.y * 0.2 - group.current.rotation.x) * (1 - Math.exp(-2 * dt));
  });
  return <group ref={group} rotation={[0.12, 0, 0.2]}>
    <mesh><sphereGeometry args={[1, 48, 32]} /><meshStandardMaterial color={palette.leather} roughness={0.5} metalness={0.15} /></mesh>
    {panels.map((v, i) => <group key={i} position={v.clone().multiplyScalar(1.004)} quaternion={new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), v)}>
      <mesh><circleGeometry args={[0.22, 5]} /><meshStandardMaterial color={palette.seam} roughness={0.7} /></mesh>
      <mesh position-z={0.001}><circleGeometry args={[0.195, 5]} /><meshStandardMaterial color={palette.gold} roughness={0.26} metalness={0.8} /></mesh>
    </group>)}
  </group>;
}

export default function FootballScene() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(media.matches);
    update(); media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  return <div className="football-scene" aria-label="Ballon de football doré animé">
    <Canvas dpr={[1, 1.5]} camera={{ position: [0, 0, 4.2], fov: 38 }} frameloop={reduced ? "demand" : "always"} fallback={<span className="text-4xl">⚽</span>}>
      <ambientLight intensity={0.7} />
      <directionalLight position={[3, 4, 5]} intensity={2.5} />
      <Environment resolution={64}><Lightformer intensity={2} position={[0, 3, 2]} scale={[4, 4, 1]} /><Lightformer intensity={1} position={[-3, 0, 1]} scale={[2, 4, 1]} /></Environment>
      <Ball reduced={reduced} />
    </Canvas>
  </div>;
}