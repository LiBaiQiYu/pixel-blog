// Sub-stepped damped harmonic oscillator & DampedDragAnimation physics
// Parameters strictly follow .agents/skills/webgl-liquid-glass/SKILL.md:
// - value: damping=1.0, stiffness=1000
// - velocity: damping=0.5, stiffness=300
// - pressProgress: damping=1.0 (button 0.5), stiffness=1000 (button 300)
// - scaleX / scaleY: damping=0.6 / 0.7, stiffness=250
// - InteractiveHighlight: damping=0.5, stiffness=300

export class DampedSpring {
  value: number;
  target: number;
  velocity: number;
  dampingRatio: number;
  stiffness: number;
  epsilon: number;

  constructor(
    initial: number,
    dampingRatio: number,
    stiffness: number,
    epsilon = 1e-4
  ) {
    this.value = initial;
    this.target = initial;
    this.velocity = 0;
    this.dampingRatio = dampingRatio;
    this.stiffness = stiffness;
    this.epsilon = epsilon;
  }

  snap(v: number) {
    this.value = v;
    this.target = v;
    this.velocity = 0;
  }

  isSettled(): boolean {
    return (
      Math.abs(this.target - this.value) <= this.epsilon &&
      Math.abs(this.velocity) <= this.epsilon * 10
    );
  }

  step(dtRaw: number): number {
    // Clamp dt <= 32ms to prevent spring explosion after background tab switch
    const dt = Math.min(Math.max(dtRaw, 0), 0.032);
    if (dt === 0) return this.value;
    if (this.isSettled()) {
      this.value = this.target;
      this.velocity = 0;
      return this.value;
    }

    // Fixed sub-steps (<= 4ms) for unconditional stability at high stiffness (k=1000)
    const subSteps = Math.max(1, Math.ceil(dt / 0.004));
    const h = dt / subSteps;
    const c = 2 * this.dampingRatio * Math.sqrt(this.stiffness);

    for (let i = 0; i < subSteps; i++) {
      const accel =
        -this.stiffness * (this.value - this.target) - c * this.velocity;
      this.velocity += accel * h;
      this.value += this.velocity * h;
    }

    if (this.isSettled()) {
      this.value = this.target;
      this.velocity = 0;
    }
    return this.value;
  }
}

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/**
 * DampedDragAnimation for the nested Liquid Glass Tab Indicator Capsule.
 * Tracks normalized tab index [0..count-1], press progress [0..1],
 * smoothed velocity, and volume-conserving jelly deformation (scaleX / scaleY).
 */
export class LiquidTabSpring {
  readonly indexSpring: DampedSpring;
  readonly velocitySpring: DampedSpring;
  readonly pressSpring: DampedSpring;
  readonly scaleXSpring: DampedSpring;
  readonly scaleYSpring: DampedSpring;

  private lastIndexValue: number;
  private clickPulseTimer = 0;
  private isDragging = false;
  private isPressed = false;
  pressLocalX = 0.5;
  pressLocalY = 0.5;

  constructor(initialIndex: number) {
    this.indexSpring = new DampedSpring(initialIndex, 0.92, 680, 1e-4);
    this.velocitySpring = new DampedSpring(0, 0.5, 300, 1e-3);
    this.pressSpring = new DampedSpring(0, 1.0, 1000, 1e-3);
    this.scaleXSpring = new DampedSpring(1, 0.6, 250, 1e-4);
    this.scaleYSpring = new DampedSpring(1, 0.7, 250, 1e-4);
    this.lastIndexValue = initialIndex;
  }

  snapToIndex(index: number) {
    this.indexSpring.snap(index);
    this.velocitySpring.snap(0);
    this.pressSpring.snap(0);
    this.scaleXSpring.snap(1);
    this.scaleYSpring.snap(1);
    this.lastIndexValue = index;
    this.clickPulseTimer = 0;
  }

  setTargetIndex(index: number, animatePulse: boolean) {
    if (Math.abs(this.indexSpring.target - index) > 1e-3 && animatePulse) {
      // Trigger a tactile liquid glass lift & chromatic dispersion pulse while sliding
      this.clickPulseTimer = 0.24;
    }
    this.indexSpring.target = index;
  }

  beginPress(localNormX: number, localNormY: number) {
    this.isPressed = true;
    this.pressLocalX = clamp(localNormX, 0, 1);
    this.pressLocalY = clamp(localNormY, 0, 1);
    this.pressSpring.target = 1;
  }

  updateDrag(targetIndex: number, localNormX: number, localNormY: number) {
    this.isDragging = true;
    this.isPressed = true;
    this.indexSpring.dampingRatio = 1.0;
    this.indexSpring.stiffness = 1000;
    this.indexSpring.target = targetIndex;
    this.pressSpring.target = 1;
    this.pressLocalX = clamp(localNormX, 0, 1);
    this.pressLocalY = clamp(localNormY, 0, 1);
  }

  endPress(snapIndex?: number) {
    this.isDragging = false;
    this.isPressed = false;
    this.indexSpring.dampingRatio = 0.92;
    this.indexSpring.stiffness = 680;
    if (snapIndex !== undefined) {
      this.indexSpring.target = snapIndex;
    }
    if (this.clickPulseTimer <= 0) {
      this.pressSpring.target = 0;
    }
  }

  step(dtRaw: number) {
    const dt = Math.min(Math.max(dtRaw, 0.001), 0.032);

    if (this.clickPulseTimer > 0) {
      this.clickPulseTimer = Math.max(0, this.clickPulseTimer - dt);
      this.pressSpring.target = this.clickPulseTimer > 0 || this.isPressed ? 0.92 : 0;
    } else {
      this.pressSpring.target = this.isPressed ? 1 : 0;
    }

    const pos = this.indexSpring.step(dt);
    const instantVel = (pos - this.lastIndexValue) / dt; // tabs per second
    this.lastIndexValue = pos;

    // Normalize velocity so 1 tab crossing produces expressive volume-conserving jelly stretch
    this.velocitySpring.target = clamp(instantVel * 0.055, -0.35, 0.35);
    const smoothVel = this.velocitySpring.step(dt);
    const p = this.pressSpring.step(dt);

    // Base lift scale when pressed/gliding + volume-conserving jelly stretch from SKILL.md
    const baseScaleX = 1 + 0.075 * p;
    const baseScaleY = 1 + 0.11 * p;
    const vAbs = Math.abs(smoothVel);
    this.scaleXSpring.target = baseScaleX / (1 - clamp(vAbs * 0.75, 0, 0.2));
    this.scaleYSpring.target = baseScaleY * (1 - clamp(vAbs * 0.25, 0, 0.18));

    const sx = this.scaleXSpring.step(dt);
    const sy = this.scaleYSpring.step(dt);

    return {
      index: pos,
      pressProgress: clamp(p, 0, 1),
      scaleX: sx,
      scaleY: sy,
      isDragging: this.isDragging,
    };
  }

  isSettled(): boolean {
    return (
      !this.isPressed &&
      !this.isDragging &&
      this.clickPulseTimer <= 0 &&
      this.indexSpring.isSettled() &&
      this.velocitySpring.isSettled() &&
      this.pressSpring.isSettled() &&
      this.scaleXSpring.isSettled() &&
      this.scaleYSpring.isSettled()
    );
  }
}

/**
 * Spring animation state for a Layer-2 LiquidButton (right-side navbar pills).
 */
export class LiquidButtonSpring {
  readonly pressSpring: DampedSpring;
  readonly hoverSpring: DampedSpring;
  readonly scaleXSpring: DampedSpring;
  readonly scaleYSpring: DampedSpring;
  pressLocalX = 0.5;
  pressLocalY = 0.5;
  hovered = false;
  pressed = false;

  constructor() {
    this.pressSpring = new DampedSpring(0, 0.5, 300, 1e-3);
    this.hoverSpring = new DampedSpring(0, 0.85, 340, 1e-3);
    this.scaleXSpring = new DampedSpring(1, 0.6, 250, 1e-4);
    this.scaleYSpring = new DampedSpring(1, 0.7, 250, 1e-4);
  }

  setHovered(h: boolean) {
    this.hovered = h;
    this.hoverSpring.target = h ? 1 : 0;
  }

  setPressed(p: boolean, normX?: number, normY?: number) {
    this.pressed = p;
    this.pressSpring.target = p ? 1 : 0;
    if (normX !== undefined) this.pressLocalX = clamp(normX, 0, 1);
    if (normY !== undefined) this.pressLocalY = clamp(normY, 0, 1);
  }

  step(dtRaw: number) {
    const dt = Math.min(Math.max(dtRaw, 0.001), 0.032);
    const p = clamp(this.pressSpring.step(dt), 0, 1);
    const h = clamp(this.hoverSpring.step(dt), 0, 1);

    // Tactile liquid button pop: slight swell on hover, soft compress-stretch on press
    const targetScaleX = this.pressed ? 1.07 : this.hovered ? 1.045 : 1.0;
    const targetScaleY = this.pressed ? 0.94 : this.hovered ? 1.045 : 1.0;
    this.scaleXSpring.target = targetScaleX;
    this.scaleYSpring.target = targetScaleY;

    return {
      pressProgress: p,
      hoverProgress: h,
      scaleX: this.scaleXSpring.step(dt),
      scaleY: this.scaleYSpring.step(dt),
    };
  }

  isSettled(): boolean {
    return (
      this.pressSpring.isSettled() &&
      this.hoverSpring.isSettled() &&
      this.scaleXSpring.isSettled() &&
      this.scaleYSpring.isSettled()
    );
  }
}
