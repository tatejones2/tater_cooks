import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';

/**
 * A small, procedural, low-poly still life: plate, olives, tomato halves, a lemon slice and a
 * wooden spoon. Matte materials, soft light, orthographic camera, rendered on demand.
 * One gentle entrance, then it only re-renders when the pointer tilts it.
 */
const C = {
  plate: '#FFFDF7',
  plateInner: '#F3EBDD',
  rim: '#D6AC54',
  olive: '#48563C',
  oliveLight: '#5B6B4C',
  tomato: '#B84B2D',
  tomatoInner: '#D9694A',
  lemon: '#D6AC54',
  lemonInner: '#F5EAD0',
  wood: '#C89B5A',
  shadow: '#252C23',
};

function mat(color: string, roughness = 0.85) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness: 0, flatShading: true });
}

function Scene({ pointer }: { pointer: React.RefObject<{ x: number; y: number }> }) {
  const group = useRef<THREE.Group>(null);
  const { invalidate } = useThree();
  const start = useRef<number | null>(null);
  const settled = useRef(false);

  const materials = useMemo(
    () => ({
      plate: mat(C.plate, 0.6),
      plateInner: mat(C.plateInner, 0.7),
      rim: mat(C.rim, 0.7),
      olive: mat(C.olive),
      oliveLight: mat(C.oliveLight),
      tomato: mat(C.tomato, 0.7),
      tomatoInner: mat(C.tomatoInner, 0.8),
      lemon: mat(C.lemon, 0.7),
      lemonInner: mat(C.lemonInner, 0.9),
      wood: mat(C.wood, 0.9),
      shadow: new THREE.MeshBasicMaterial({ color: C.shadow, transparent: true, opacity: 0.07 }),
    }),
    [],
  );

  const geometries = useMemo(() => {
    const profile = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(1.9, 0),
      new THREE.Vector2(2.05, 0.06),
      new THREE.Vector2(2.6, 0.32),
      new THREE.Vector2(2.68, 0.36),
      new THREE.Vector2(2.6, 0.38),
      new THREE.Vector2(2.0, 0.16),
      new THREE.Vector2(0, 0.12),
    ];
    return {
      plate: new THREE.LatheGeometry(profile, 48),
      inner: new THREE.CircleGeometry(1.85, 48),
      rim: new THREE.TorusGeometry(2.42, 0.035, 6, 64),
      olive: new THREE.IcosahedronGeometry(0.36, 1),
      tomatoHalf: new THREE.SphereGeometry(0.62, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2),
      tomatoFace: new THREE.CircleGeometry(0.6, 20),
      lemon: new THREE.CylinderGeometry(0.62, 0.62, 0.14, 24),
      lemonFace: new THREE.CircleGeometry(0.52, 24),
      handle: new THREE.CylinderGeometry(0.09, 0.12, 3.2, 10),
      bowl: new THREE.SphereGeometry(0.5, 14, 10),
      shadow: new THREE.CircleGeometry(2.75, 40),
    };
  }, []);

  useEffect(
    () => () => {
      Object.values(materials).forEach((m) => m.dispose());
      Object.values(geometries).forEach((g) => g.dispose());
    },
    [materials, geometries],
  );

  useFrame((state) => {
    const g = group.current;
    if (!g) return;
    start.current ??= state.clock.elapsedTime;
    const t = Math.min(1, (state.clock.elapsedTime - start.current) / 0.9);
    const ease = 1 - Math.pow(1 - t, 3);
    const p = pointer.current ?? { x: 0, y: 0 };
    const targetY = -0.35 + p.x * 0.12;
    const targetX = p.y * 0.06;
    g.scale.setScalar(0.9 + 0.1 * ease);
    g.position.y = -0.3 * (1 - ease);
    g.rotation.y += (targetY - g.rotation.y) * 0.12;
    g.rotation.x += (targetX - g.rotation.x) * 0.12;
    const moving = Math.abs(targetY - g.rotation.y) > 0.0005 || Math.abs(targetX - g.rotation.x) > 0.0005;
    if (t < 1 || moving) invalidate();
    else settled.current = true;
  });

  return (
    <group ref={group} rotation={[0, -0.35, 0]}>
      <mesh geometry={geometries.shadow} material={materials.shadow} rotation={[-Math.PI / 2, 0, 0]} position={[0.22, -0.02, 0.22]} />
      <mesh geometry={geometries.plate} material={materials.plate} />
      <mesh geometry={geometries.inner} material={materials.plateInner} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.125, 0]} />
      <mesh geometry={geometries.rim} material={materials.rim} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.3, 0]} />

      {/* tomato halves */}
      <group position={[-0.8, 0.12, 0.3]}>
        <mesh geometry={geometries.tomatoHalf} material={materials.tomato} />
        <mesh geometry={geometries.tomatoFace} material={materials.tomatoInner} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.002, 0]} />
      </group>
      <group position={[-0.35, 0.36, -0.55]} rotation={[0.9, 0.4, 0.2]}>
        <mesh geometry={geometries.tomatoHalf} material={materials.tomato} />
        <mesh geometry={geometries.tomatoFace} material={materials.tomatoInner} rotation={[Math.PI / 2, 0, 0]} position={[0, 0.002, 0]} />
      </group>

      {/* olives */}
      <mesh geometry={geometries.olive} material={materials.olive} position={[0.25, 0.4, 0.45]} scale={[1.15, 0.85, 0.85]} rotation={[0, 0.6, 0]} />
      <mesh geometry={geometries.olive} material={materials.oliveLight} position={[0.6, 0.4, -0.05]} scale={[1.15, 0.85, 0.85]} rotation={[0, -0.4, 0]} />
      <mesh geometry={geometries.olive} material={materials.olive} position={[0.15, 0.4, -0.3]} scale={[1.15, 0.85, 0.85]} rotation={[0, 1.2, 0]} />

      {/* lemon slice */}
      <group position={[1.05, 0.2, 0.75]} rotation={[0.08, 0, -0.05]}>
        <mesh geometry={geometries.lemon} material={materials.lemon} />
        <mesh geometry={geometries.lemonFace} material={materials.lemonInner} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.072, 0]} />
      </group>

      {/* wooden spoon */}
      <group position={[2.35, 0.1, 1.75]} rotation={[0, 1.15, Math.PI / 2]}>
        <mesh geometry={geometries.handle} material={materials.wood} />
        <mesh geometry={geometries.bowl} material={materials.wood} position={[0, 1.85, 0]} scale={[0.8, 1.15, 0.35]} />
      </group>
    </group>
  );
}

export default function StillLife3D({ onReady }: { onReady?: () => void }) {
  const pointer = useRef({ x: 0, y: 0 });
  const wrap = useRef<HTMLDivElement>(null);
  const invalidateRef = useRef<(() => void) | null>(null);

  // Track the pointer over the hero without capturing events (no scroll interference).
  useEffect(() => {
    const hero = wrap.current?.closest('[data-hero]') as HTMLElement | null;
    if (!hero) return;
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const r = hero.getBoundingClientRect();
      pointer.current = { x: ((e.clientX - r.left) / r.width) * 2 - 1, y: ((e.clientY - r.top) / r.height) * 2 - 1 };
      invalidateRef.current?.();
    };
    const onLeave = () => {
      pointer.current = { x: 0, y: 0 };
      invalidateRef.current?.();
    };
    hero.addEventListener('pointermove', onMove, { passive: true });
    hero.addEventListener('pointerleave', onLeave);
    return () => {
      hero.removeEventListener('pointermove', onMove);
      hero.removeEventListener('pointerleave', onLeave);
    };
  }, []);

  return (
    <div ref={wrap} style={{ width: '100%', height: '100%', pointerEvents: 'none' }} aria-hidden>
      <Canvas
        orthographic
        flat
        frameloop="demand"
        dpr={[1, 1.5]}
        gl={{ antialias: true, alpha: true, powerPreference: 'low-power' }}
        camera={{ position: [6, 5.2, 8], zoom: 56, near: 0.1, far: 50 }}
        onCreated={({ camera, invalidate }) => {
          camera.lookAt(0.4, 0.1, 0.3);
          invalidateRef.current = invalidate;
          onReady?.();
        }}
        style={{ pointerEvents: 'none' }}
        events={undefined}
      >
        <hemisphereLight args={["#FFF8EA", "#B9A98A", 1.2]} />
        <directionalLight position={[4, 8, 5]} intensity={1.6} color="#FFF4E0" />
        <directionalLight position={[-6, 3, -2]} intensity={0.35} color="#E6E8DC" />
        <Scene pointer={pointer} />
      </Canvas>
    </div>
  );
}
