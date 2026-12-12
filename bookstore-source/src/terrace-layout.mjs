// Ground coordinates are registered to the verified archived terrace mesh.
export const SNOW_THRESHOLD = -1.92
const walkable = [
  [-2.2, 2.2, -1.53, 2.46],
  [-1.37, -.86, -2.04, -1.49],
  [-1.75, -.55, -3.31, -2],
]
const furniture = [
  [-1.17, -.37, -.68, .045],
  [-.59, .09, -1.29, -.74],
  [1.51, 1.94, -1.31, -.85],
  [-1.72, -1.025, -2.91, -2.34],
]
const radius = .14
const clamp = (value, min, max) => Math.max(min, Math.min(max, value))
export const terraceRegion = z => z < SNOW_THRESHOLD ? 'snow' : 'terrace'

function valid(x,z){
  return walkable.some(([left,right,front,back]) => x>=left && x<=right && z>=front && z<=back)
    && !furniture.some(([left,right,front,back]) => Math.hypot(x-clamp(x,left,right),z-clamp(z,front,back)) < radius)
}

export function placeOnTerrace(x,z){
  if (valid(x,z)) return {x,z}
  for(let distance=.045;distance<=.63;distance+=.045){
    for(let n=0;n<24;n++){
      const angle=n*Math.PI/12
      const candidate={x:x+Math.cos(angle)*distance,z:z+Math.sin(angle)*distance}
      if(terraceRegion(candidate.z)===terraceRegion(z) && valid(candidate.x,candidate.z)) return candidate
    }
  }
  return null
}

export function slideOnTerrace(pose,dx,dz){
  const distance=Math.hypot(dx,dz)
  if(!Number.isFinite(distance) || !distance || !valid(pose.x,pose.z)) return pose
  const stride=Math.min(distance,.16)
  const count=Math.ceil(stride/.03)
  const scale=stride/distance/count
  let {x,z}=pose
  for(let i=0;i<count;i++){
    if(valid(x+dx*scale,z)) x+=dx*scale
    if(valid(x,z+dz*scale)) z+=dz*scale
  }
  return x===pose.x && z===pose.z ? pose : {x,z}
}

export function snowDuskMix(sample,z){
  if(!sample?.params || !Number.isFinite(z)) return 0
  const dusk=sample.slot==='dusk' ? sample.progress : sample.from==='dusk' ? 1-sample.progress : 0
  const depth=clamp((SNOW_THRESHOLD-z)/.30,0,1)
  return .44 * clamp(dusk,0,1) * depth ** 2 * (3-2*depth)
}
