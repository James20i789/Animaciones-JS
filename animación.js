function createWanderingPath(start,dir,segments,jitterScale, edPoint){
    let pts = [start.clone()];
    let curr = start.clone();
    let cDir = dir.clone().normalize();
    for(let i = 0; i < segments; i++){
        cdir.x += (Math.random() - 0.5) * jitterScale;
        cdir.y += (Math.random() - 0.5) * jitterScale;
        cdir.z += (Math.random() - 0.5) * jitterScale;
        cdir.normalize();
        curr = curr.clone().add(cdir.clone().multiplyScalar(length / segments));
        pts.push(curr);
}
if(edPoint){
    const approach = endPoint.clone().add(new THREE.Vector3(-1.5, 0, 0));
    pts[pts.length - 1] = approach;
    pts.push(edPoint.clone());
}
return new THREE.CatmullRomCurve3(pts);
}