const MIN_SIZE = 18

// Match CSS rotate() around the centre. Keep quarter turns exact.
function basis(rotation = 0) {
  const radians = rotation * Math.PI / 180
  const clean = n => Math.abs(n) < 1e-12 ? 0 : n
  return { c: clean(Math.cos(radians)), s: clean(Math.sin(radians)) }
}

export function hitCorner(item, rect, clientX, clientY, zoom) {
  const { c, s } = basis(item.rotation)
  const dx = clientX - rect.left - rect.width / 2
  const dy = clientY - rect.top - rect.height / 2
  const x = c * dx + s * dy
  const y = c * dy - s * dx
  const w = item.w * zoom, h = item.h * zoom
  const hit = Math.min(14, w * .28, h * .28)
  if (Math.abs(Math.abs(x) - w / 2) > hit || Math.abs(Math.abs(y) - h / 2) > hit) return 'move'
  return (y < 0 ? 'n' : 's') + (x < 0 ? 'w' : 'e')
}

export function resizeCursor(item, corner) {
  if (corner === 'move') return 'grab'
  const diagonal = corner === 'nw' || corner === 'se' ? 1 : 3
  const axis = item.isWall ? 0 : item.type === 'iwall' ? (item.h > item.w ? 2 : 0)
    : corner.length === 1 ? ('ew'.includes(corner) ? 0 : 2) : diagonal
  return ['ew-resize','nwse-resize','ns-resize','nesw-resize'][(axis + (item.rotation || 0) / 45) % 4]
}

function extents(item, c, s) {
  return {
    rx: (Math.abs(c) * item.w + Math.abs(s) * item.h) / 2,
    ry: (Math.abs(s) * item.w + Math.abs(c) * item.h) / 2,
  }
}

export function fitPosition(item, roomW, roomH) {
  const { c, s } = basis(item.rotation)
  const { rx, ry } = extents(item, c, s)
  // Centre oversized pieces without changing the user's dimensions.
  const fit = (pos, size, radius, limit) => radius * 2 > limit
    ? (limit - size) / 2
    : Math.max(radius - size / 2, Math.min(pos, limit - radius - size / 2))
  return { x: fit(item.x, item.w, rx, roomW), y: fit(item.y, item.h, ry, roomH) }
}

// The grip sits on the local top edge, then tries other sides near a wall.
export function rotationGrip(item, roomW, roomH, zoom) {
  const cx = item.x + item.w / 2, cy = item.y + item.h / 2
  const partition = item.type === 'iwall'
  const sides = partition ? (item.h > item.w ? [270,90] : [0,180]) : [0,270,180,90]
  const size = Math.max(22, 20 / zoom)
  for (const side of sides) {
    const angle = (item.rotation || 0) + side
    const { c, s } = basis(angle)
    const reach = (side % 180 ? item.w : item.h) / 2
    const span = side % 180 ? item.h : item.w
    // Give small corner grips and the bottom/right axis grips extra clearance.
    const clearance = !partition && (span < 56 || side===180 || side===90) ? 25 : 12
    const gap = size / 2 + clearance
    const x = cx + s * (reach + gap), y = cy - c * (reach + gap)
    if (Math.min(x,y,roomW-x,roomH-y) >= size / 2)
      return {x,y,angle,gap,size}
  }
  // At low zoom a tiny piece in a corner has no clear edge midpoint.
  // Extend past a corner instead, leaving room for its resize grip.
  const reach = Math.hypot(item.w,item.h) / 2
  const gap = size / 2 + 27
  for (const side of [45,135,225,315]) {
    const angle = (item.rotation || 0) + side
    const { c, s } = basis(angle)
    const x = cx + s * (reach + gap), y = cy - c * (reach + gap)
    if (Math.min(x,y,roomW-x,roomH-y) >= size / 2)
      return {x,y,angle,gap,size}
  }
  // A piece can fill the entire room. Keep its control within the plan.
  const inside = (p,limit) => Math.max(size/2,Math.min(p,limit-size/2))
  return {x:inside(cx,roomW),y:inside(cy-item.h/2+size,roomH),angle:0,gap:0,size}
}

export function rotatePiece(original, delta, roomW, roomH) {
  const rotation = ((original.rotation || 0) + Math.round(delta / 45) * 45 + 360) % 360
  return {rotation,...fitPosition({...original,rotation},roomW,roomH)}
}

export function resizePiece(start, corner, dx, dy) {
  const { c, s } = basis(start.rotation)
  const east = corner.endsWith('e') ? 1 : -1
  const south = corner.startsWith('s') ? 1 : -1
  // Signed local axes point from the stationary corner to the dragged one.
  const ux = east * c, uy = east * s, vx = -south * s, vy = south * c
  const verticalWall = start.type === 'iwall' && start.h > start.w
  const lockWidth = verticalWall || corner === 'n' || corner === 's'
  const lockHeight = start.isWall || (start.type === 'iwall' && !verticalWall) || corner === 'w' || corner === 'e'
  let dw = lockWidth ? 0 : Math.max(Math.min(0, MIN_SIZE - start.w), dx * ux + dy * uy)
  let dh = lockHeight ? 0 : Math.max(Math.min(0, MIN_SIZE - start.h), dx * vx + dy * vy)
  const cx = start.x + start.w / 2, cy = start.y + start.h / 2
  const { rx, ry } = extents(start, c, s)

  // At a diagonal both local edges can grow towards the same room boundary.
  // Limit only outward growth, keeping shrinkage and the opposite corner fixed.
  function limitGrowth(u, v, gap) {
    const a = Math.max(0, u), b = Math.max(0, v)
    const growth = a * Math.max(0, dw) + b * Math.max(0, dh)
    const available = Math.max(0, gap) - a * Math.min(0, dw) - b * Math.min(0, dh)
    if (growth <= available) return
    if (a && dw > 0) dw *= available / growth
    if (b && dh > 0) dh *= available / growth
  }
  limitGrowth(-ux, -vx, cx - rx)
  limitGrowth(ux, vx, start.roomW - cx - rx)
  limitGrowth(-uy, -vy, cy - ry)
  limitGrowth(uy, vy, start.roomH - cy - ry)

  return {
    w: start.w + dw, h: start.h + dh,
    x: start.x + (ux * dw + vx * dh - dw) / 2,
    y: start.y + (uy * dw + vy * dh - dh) / 2,
  }
}
