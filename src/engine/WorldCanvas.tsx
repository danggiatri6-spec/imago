import { Canvas } from "@react-three/fiber";
import { Float, MeshDistortMaterial, OrbitControls, Sphere } from "@react-three/drei";

function Core() {
  return (
    <Float speed={1.2} rotationIntensity={0.35} floatIntensity={0.7}>
      <Sphere args={[1.05, 64, 64]}>
        <MeshDistortMaterial
          color="#b8f36b"
          roughness={0.22}
          metalness={0.35}
          distort={0.28}
          speed={1.5}
        />
      </Sphere>
    </Float>
  );
}

export function WorldCanvas() {
  return (
    <Canvas camera={{ position: [0, 0, 4.2], fov: 42 }} dpr={[1, 1.75]}>
      <color attach="background" args={["#171d1b"]} />
      <ambientLight intensity={0.8} />
      <directionalLight position={[3, 4, 5]} intensity={2.2} />
      <pointLight position={[-3, -2, -3]} intensity={1.1} color="#b8f36b" />
      <Core />
      <OrbitControls enablePan={false} minDistance={3.2} maxDistance={5.5} />
    </Canvas>
  );
}
