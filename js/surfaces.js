// 街の静止メッシュを街座標の三角形に展開。走行中に動かないので、
// 端末とシミュレーションの両方で同じ空間分割を一度だけ作る。
import * as THREE from '../vendor/three.module.min.js';
export function indexSurfaces(root,add){
  const faces=[],matrix=new THREE.Matrix4();
  root.updateMatrixWorld(true);
  root.traverse(mesh=>{
    if(!mesh.isMesh||mesh.material.transparent)return; // 遠景の空の書き割り
    const {position}=mesh.geometry.attributes,index=mesh.geometry.index;
    const [kind,hp]=mesh.userData.anchor||['stop',6];
    const count=mesh.isInstancedMesh?mesh.count:1;
    mesh.userData.anchorIds=[];
    for(let i=0;i<count;i++){
      if(mesh.isInstancedMesh){
        mesh.getMatrixAt(i,matrix);matrix.premultiply(mesh.matrixWorld);
      }else matrix.copy(mesh.matrixWorld);
      const id=add(kind,hp);
      mesh.userData.anchorIds.push(id);
      const pts=Array.from({length:position.count},(_,j)=>
        new THREE.Vector3().fromBufferAttribute(position,j).applyMatrix4(matrix));
      const point=j=>pts[index?index.getX(j):j];
      for(let j=0;j<(index?.count||position.count);j+=3){
        const a=point(j),b=point(j+1),c=point(j+2);
        faces.push({a,b,c,id,x:a.x+b.x+c.x,z:a.z+b.z+c.z});
      }
    }
  });
  function split(list){
    const bounds=new THREE.Box3();
    for(const f of list)bounds.expandByPoint(f.a).expandByPoint(f.b).expandByPoint(f.c);
    if(list.length<=12)return {bounds,list};
    const axis=bounds.max.x-bounds.min.x>bounds.max.z-bounds.min.z?'x':'z';
    list.sort((a,b)=>a[axis]-b[axis]);
    const mid=list.length>>1;
    return {bounds,left:split(list.slice(0,mid)),right:split(list.slice(mid))};
  }
  const tree=split(faces),ray=new THREE.Ray(),p=new THREE.Vector3(),n=new THREE.Vector3();
  let best,hit;
  function visit(node){
    if(!node.bounds.containsPoint(ray.origin)&&
      (!ray.intersectBox(node.bounds,p)||ray.origin.distanceToSquared(p)>best))return;
    if(!node.list){visit(node.left);visit(node.right);return;}
    for(const {a,b,c,id} of node.list){
      if(!ray.intersectTriangle(a,b,c,false,p))continue;
      const d=ray.origin.distanceToSquared(p);
      if(d>=best||d<.0001)continue;
      best=d;
      THREE.Triangle.getNormal(a,b,c,n);
      if(n.dot(ray.direction)>0)n.negate();
      hit={id,x:p.x,y:p.y,z:p.z,normal:n.toArray()};
    }
  }
  return (o,v,limit)=>{
    ray.set(o,v);best=limit*limit;hit=null;
    visit(tree);
    return hit;
  };
}
