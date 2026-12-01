/**
 * Shared 2D Isometric Affine Matrix helper used identically by both:
 * - Live Vector 3D Preview (Mockup3DView.tsx via CSS matrix(a, c, b, d, 0, 0))
 * - Figma Canvas Generator (mockup-3d-generator.ts via node.relativeTransform)
 *
 * Enforces exact unit-length columns (sqrt(a^2+c^2) === 1, sqrt(b^2+d^2) === 1)
 * so Figma preserves every angle & shear coefficient verbatim without renormalizing.
 */
export function calculateMockupTransform(
  pitchDeg: number,
  yawDeg: number
): { a: number; b: number; c: number; d: number } {
  const p = Math.max(-30, Math.min(30, pitchDeg));
  const y = Math.max(-45, Math.min(45, yawDeg));

  const angleXDeg = y * 0.48 + p * 0.42;
  const angleYDeg = -y * 0.36 - p * 0.42;

  const angleX = (angleXDeg * Math.PI) / 180;
  const angleY = (angleYDeg * Math.PI) / 180;

  const a = Math.cos(angleX);
  const c = Math.sin(angleX);
  const b = -Math.sin(angleY);
  const d = Math.cos(angleY);

  return { a, b, c, d };
}
