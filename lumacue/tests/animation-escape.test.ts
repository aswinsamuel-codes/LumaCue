import { describe, expect, it } from 'vitest'
import { checkAnimation } from '@/lib/show/animation'

// Animation code arrives in show files other people share, and runs in the app (as JavaScript) and on the costume.
describe('animation code cannot reach outside its sandbox', () => {
  it('refuses globals, members, strings, brackets and the compiler’s own names', () => {
    for (const code of [
      'r = __h.constructor;', 'r = __in;', 'r = this;', 'r = globalThis;', 'r = constructor;', 'r = Function;',
      'r = (1).constructor;', 'r = sin.constructor;', 'r = "a";', 'r = `x`;', 'r = process;', 'float __h = 1; r = __h;',
      'r = __proto__;', 'r = x[0];', 'r = x.y;', 'r = 1; } fetch("x"); {', 'r = wave;', 'r = require;', 'r = window;',
    ]) expect(checkAnimation(code).problems.length, code).toBeGreaterThan(0)
  })
})
