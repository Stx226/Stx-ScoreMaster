import { Canvas, useFrame } from "@react-three/fiber";
import { Environment, Lightformer } from "@react-three/drei";
import { useEffect, useMemo, useRef, useState } from "react";
import { Color, DodecahedronGeometry, Group, Quaternion, SRGBColorSpace, Vector3 } from "three";
import { FontLoader } from "three/addons/loaders/FontLoader.js";
import { TextGeometry } from "three/addons/geometries/TextGeometry.js";
import typeface from "@/assets/stx-typeface.json";

function Regalia({ reduced }: { reduced: boolean }) {
  const group = useRef<Group>(null);
  const stream = useRef<Group>(null);
  const font = useMemo(() => new FontLoader().parse(typeface), []);
  const text = useMemo(() => {
    const geometry = new TextGeometry("STX", { font, size: 1.12, depth: 0.18, curveSegments: 14, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.018, bevelSegments: 6 });
    geometry.center();
    return geometry;
  }, [font]);
  useEffect(() => () => text.dispose(), [text]);
  const palette = useMemo(() => {
    const css = getComputedStyle(document.documentElement);
    const canvas = document.createElement("canvas"); canvas.width = canvas.height = 1;
    const ctx = canvas.getContext("2d");
    const token = (name: string) => {
      if (!ctx) return new Color();
      ctx.fillStyle = css.getPropertyValue(name).trim(); ctx.fillRect(0, 0, 1, 1);
      const pixel = ctx.getImageData(0, 0, 1, 1).data;
      return new Color().setRGB((pixel[0] ?? 0) / 255, (pixel[1] ?? 0) / 255, (pixel[2] ?? 0) / 255, SRGBColorSpace);
    };
    return { gold: token("--gold"), ice: token("--diamond"), red: token("--royal") };
  }, []);
  useFrame(({ clock }, delta) => {
    if (reduced) return;
    const t = clock.getElapsedTime();
    if (group.current) group.current.rotation.y = Math.sin(t * 0.3) * 0.15;
    stream.current?.children.forEach((child, i) => {
      const a = t * 0.45 + (i / 20) * Math.PI * 2;
      const r = 2.5 + (i % 2) * 0.25;
      child.position.set(Math.cos(a) * r, -0.1 + Math.sin(a) * 0.45 + Math.sin(t + i) * 0.08, Math.sin(a) * 1.1);
      child.rotation.x += Math.min(delta, 0.05) * 0.5;
      child.rotation.z += Math.min(delta, 0.05) * 0.35;
    });
  });
  return <>
    <group ref={group} position={[0, 0.1, 0]}>
      <mesh geometry={text} position={[0, 0.05, 0]}><meshStandardMaterial color={palette.gold} metalness={0.92} roughness={0.14} envMapIntensity={1.6} /></mesh>
      <group position={[0, 1.05, 0]}>
        <mesh rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.6, 0.08, 24, 96]} /><meshStandardMaterial color={palette.gold} metalness={0.9} roughness={0.2} /></mesh>
        {Array.from({ length: 5 }, (_, i) => <group key={i} position={[(i - 2) * 0.25, 0.15, 0]}>
          <mesh rotation-z={(2 - i) * 0.14}><coneGeometry args={[0.16, i === 2 ? 0.62 : 0.46, 4]} /><meshStandardMaterial color={palette.gold} metalness={0.9} roughness={0.22} /></mesh>
          <mesh position-y={i === 2 ? 0.36 : 0.29}><octahedronGeometry args={[0.07]} /><meshStandardMaterial color={i === 2 ? palette.red : palette.ice} metalness={0.45} roughness={0.12} /></mesh>
        </group>)}
      </group>
    </group>
    <group ref={stream}>{Array.from({ length: 20 }, (_, i) => <group key={i} position={[Math.sin(i) * 2, 2.2 - i / 20 * 4.4, -0.4]} rotation={[i, 0, i * 0.7]}>
      {i % 3 === 0 ? <mesh><octahedronGeometry args={[0.14]} /><meshPhysicalMaterial color={palette.ice} metalness={0.25} roughness={0.06} clearcoat={1} clearcoatRoughness={0.05} iridescence={0.6} envMapIntensity={2} /></mesh> : <group>
        <mesh><cylinderGeometry args={[0.15, 0.15, 0.04, 48]} /><meshStandardMaterial color={palette.gold} metalness={0.95} roughness={0.21} /></mesh>
        <mesh rotation-x={Math.PI / 2} position-y={0.025}><torusGeometry args={[0.12, 0.008, 8, 48]} /><meshStandardMaterial color={palette.gold} metalness={0.9} roughness={0.18} /></mesh>
      </group>}
    </group>)}</group>
    <group position={[0, -1.2, 0.4]} scale={0.48}><Ball reduced={reduced} /></group>
  </>;
}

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
    return { gold: color("--gold-deep"), leather: color("--gold"), seam: color("--royal") };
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
    group.current.rotation.y += dt * 0.9;
    group.current.rotation.x += (pointer.y * 0.2 - group.current.rotation.x) * (1 - Math.exp(-2 * dt));
  });
  return <group ref={group} rotation={[0.12, 0, 0.2]}>
    <mesh><sphereGeometry args={[1, 64, 48]} /><meshStandardMaterial color={palette.leather} roughness={0.22} metalness={0.9} envMapIntensity={1.5} /></mesh>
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
  return <div className="football-scene" role="img" aria-label="Couronne au-dessus du mot STX, ballon doré tournant, pièces d’or et diamants en orbite">
    <Canvas dpr={[1, 2]} gl={{ antialias: true }} camera={{ position: [0, 0.1, 8.4], fov: 38 }} frameloop={reduced ? "demand" : "always"} fallback={<span className="text-gold font-display text-5xl">♛ STX</span>}>
      <ambientLight intensity={0.7} />
      <directionalLight position={[3, 4, 5]} intensity={2.5} />
      <Environment resolution={64}><Lightformer intensity={2} position={[0, 3, 2]} scale={[4, 4, 1]} /><Lightformer intensity={1} position={[-3, 0, 1]} scale={[2, 4, 1]} /></Environment>
      <Regalia reduced={reduced} />
    </Canvas>
  </div>;
}