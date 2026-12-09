import type { Variants, Transition } from 'motion/react';

export const EASE_EDITORIAL: [number, number, number, number] = [0.22, 1, 0.36, 1];
export const EASE_SETTLE: [number, number, number, number] = [0.16, 1, 0.3, 1];

export const SPRING_SNAPPY: Transition = {
  type: 'spring',
  stiffness: 420,
  damping: 32,
  mass: 0.8,
};

export const pageVariants: Variants = {
  initial: { opacity: 0, y: 10, scale: 0.994 },
  animate: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: 0.28, ease: EASE_EDITORIAL },
  },
  exit: {
    opacity: 0,
    y: -6,
    scale: 0.997,
    transition: { duration: 0.16, ease: EASE_SETTLE },
  },
};

export const staggerContainer: Variants = {
  initial: {},
  animate: {
    transition: {
      staggerChildren: 0.045,
    },
  },
};

export const staggerItem: Variants = {
  initial: { opacity: 0, y: 10, scale: 0.99 },
  animate: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: 0.26, ease: EASE_EDITORIAL },
  },
};

export const drawerVariants: Variants = {
  initial: { x: '100%', opacity: 0.8 },
  animate: {
    x: 0,
    opacity: 1,
    transition: { duration: 0.28, ease: EASE_EDITORIAL },
  },
  exit: {
    x: '100%',
    opacity: 0.6,
    transition: { duration: 0.2, ease: EASE_SETTLE },
  },
};

export const modalVariants: Variants = {
  initial: { opacity: 0, scale: 0.97, y: 8 },
  animate: {
    opacity: 1,
    scale: 1,
    y: 0,
    transition: { duration: 0.24, ease: EASE_EDITORIAL },
  },
  exit: {
    opacity: 0,
    scale: 0.98,
    y: 4,
    transition: { duration: 0.16, ease: EASE_SETTLE },
  },
};

export const wizardStepVariants: Variants = {
  initial: (direction: number) => ({
    opacity: 0,
    x: direction > 0 ? 24 : -24,
  }),
  animate: {
    opacity: 1,
    x: 0,
    transition: { duration: 0.28, ease: EASE_EDITORIAL },
  },
  exit: (direction: number) => ({
    opacity: 0,
    x: direction > 0 ? -24 : 24,
    transition: { duration: 0.18, ease: EASE_SETTLE },
  }),
};
