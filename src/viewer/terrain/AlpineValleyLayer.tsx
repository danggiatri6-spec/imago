import { useEffect, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import { createAlpineValleyWorld } from "./alpineValleyWorld";

export function AlpineValleyLayer() {
  const handle = useMemo(() => createAlpineValleyWorld(), []);

  useEffect(() => {
    return () => {
      handle.dispose();
    };
  }, [handle]);

  useFrame((state, delta) => {
    handle.update(Math.min(0.05, delta), state.clock.elapsedTime);
  });

  return <primitive object={handle.group} />;
}
