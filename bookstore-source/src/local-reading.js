import * as THREE from 'three';

// The main reader continues to fit, zoom, and turn the same physical book.
// Only rendering gets a venue-space camera and book transform.
export function createLocalReading(venue, mainEye, mainCentre) {
  const forward = mainCentre.clone().sub(mainEye);
  const yaw = Math.atan2(venue.forward.x, venue.forward.z) - Math.atan2(forward.x, forward.z);
  const rig = new THREE.Group();
  rig.name = 'local-reading-rig';
  rig.quaternion.setFromAxisAngle(new THREE.Vector3(0,1,0),yaw);
  rig.position.copy(venue.eye).sub(mainEye.clone().applyQuaternion(rig.quaternion));
  const eye = new THREE.PerspectiveCamera();

  return {
    returnFocus: venue.returnFocus,
    render(renderer,camera,root,time){
      const parent=root.parent;
      eye.copy(camera,false);
      eye.position.applyQuaternion(rig.quaternion).add(rig.position);
      eye.quaternion.premultiply(rig.quaternion);
      eye.up.applyQuaternion(rig.quaternion);
      eye.updateMatrixWorld(true);

      venue.scene.add(rig);
      rig.add(root);
      try {
        const draw=()=>renderer.render(venue.scene,eye);
        if(venue.draw) venue.draw(time,draw);
        else draw();
      } finally {
        parent.add(root);
        parent.updateMatrixWorld(true);
        rig.removeFromParent();
      }
    },
  };
}
