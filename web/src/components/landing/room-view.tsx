"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Edges, Html, useGLTF } from "@react-three/drei";
import { type Group, Mesh, type OrthographicCamera } from "three";

import { FloorMarks } from "@/components/marks";

import { type Example, marksOf, tagPoint } from "./sample";

/** Keep the whole room in frame at any size. */
function FitRoom() {
  const camera = useThree((state) => state.camera) as OrthographicCamera;
  const size = useThree((state) => state.size);
  useEffect(() => {
    camera.zoom = Math.min(size.width / 7.3, size.height / 6.4);
    camera.lookAt(0, 0.95, 0);
    camera.updateProjectionMatrix();
  }, [camera, size]);
  return null;
}

function Room() {
  const { scene } = useGLTF("/sample/room.glb");
  const room = useMemo(() => {
    const copy = scene.clone();
    copy.traverse((node) => {
      if (node instanceof Mesh) {
        node.castShadow = true;
        node.receiveShadow = true;
      }
    });
    return copy;
  }, [scene]);
  return <primitive object={room} />;
}

function Tag({ example, position }: { example: Example; position: [number, number, number] }) {
  return (
    <Html center position={position} zIndexRange={[5, 0]}>
      <span
        className="pointer-events-none block whitespace-nowrap rounded px-2 py-1 text-[0.8125rem] font-medium text-white"
        style={{ background: example.ok ? "#1f5fd6" : "#c23a2b" }}
      >
        {example.tag}
      </span>
    </Html>
  );
}

function Item({ example, size }: { example: Example; size: number[] }) {
  const ref = useRef<Group>(null);
  const [w, d, h] = size;
  const placement = example.placements[0];
  // Nothing fits: show it in the biggest gap, overlapping the furniture.
  const [x, y, z] = placement?.pos ?? [-0.7, h / 2, 1];
  const color = example.ok ? "#1f5fd6" : "#c23a2b";

  useFrame((_, delta) => {
    if (ref.current) ref.current.position.y += (y - ref.current.position.y) * Math.min(1, delta * 7);
  });

  return (
    <group ref={ref} position={[x, y + 0.7, z]}>
      <mesh rotation={[0, -(placement?.yaw_rad ?? 0), 0]}>
        <boxGeometry args={[w, h, d]} />
        <meshBasicMaterial color={color} transparent opacity={0.28} depthWrite={false} />
        <Edges color={color} />
      </mesh>
      <Tag example={example} position={[0, h / 2 + 0.28, 0]} />
    </group>
  );
}

function Turntable({ drag, still, children }: { drag: React.RefObject<number>; still: boolean; children: React.ReactNode }) {
  const ref = useRef<Group>(null);
  useFrame(({ clock }) => {
    if (ref.current) ref.current.rotation.y = drag.current + (still ? 0 : Math.sin(clock.elapsedTime / 4) * 0.12);
  });
  return <group ref={ref}>{children}</group>;
}

export function RoomView({ example, still }: { example: Example | null; still: boolean }) {
  const drag = useRef(0);
  const lastX = useRef<number | null>(null);
  const wrapper = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    if (wrapper.current) observer.observe(wrapper.current);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={wrapper}
      className="h-full w-full cursor-grab touch-pan-y active:cursor-grabbing"
      role="img"
      aria-label="3D model of a studio flat with the answer drawn in it"
      onPointerDown={(event) => {
        lastX.current = event.clientX;
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        if (lastX.current === null) return;
        drag.current = Math.max(-0.65, Math.min(0.65, drag.current + (event.clientX - lastX.current) * 0.006));
        lastX.current = event.clientX;
      }}
      onPointerUp={() => (lastX.current = null)}
      onPointerCancel={() => (lastX.current = null)}
    >
      <Canvas orthographic flat shadows dpr={[1, 2]} frameloop={visible ? "always" : "never"} camera={{ position: [6, 5.4, 6], near: 0.1, far: 50 }}>
        <FitRoom />
        <hemisphereLight args={["#ffffff", "#d5dcdf", 2.1]} />
        <directionalLight
          position={[4, 7, 2.5]}
          intensity={1.5}
          color="#fff4e4"
          castShadow
          shadow-mapSize={[2048, 2048]}
          shadow-normalBias={0.03}
          shadow-camera-left={-4.5}
          shadow-camera-right={4.5}
          shadow-camera-top={4.5}
          shadow-camera-bottom={-4.5}
        />
        <Suspense fallback={null}>
          <Turntable drag={drag} still={still}>
            <Room />
            {example?.size_m ? <Item key={example.label} example={example} size={example.size_m} /> : null}
            {example && !example.size_m ? (
              <>
                <FloorMarks marks={marksOf(example)} />
                <Tag example={example} position={tagPoint(example)} />
              </>
            ) : null}
          </Turntable>
        </Suspense>
      </Canvas>
    </div>
  );
}

useGLTF.preload("/sample/room.glb");
