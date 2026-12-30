import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

afterEach(cleanup)

// jsdom lacks these; Radix popovers, the list's sticky headers and the board's scroll-into-view call them.
class ObserverStub { observe() {} unobserve() {} disconnect() {} }
globalThis.ResizeObserver ??= ObserverStub as unknown as typeof ResizeObserver
globalThis.IntersectionObserver ??= ObserverStub as unknown as typeof IntersectionObserver
Element.prototype.scrollIntoView ??= () => {}
