import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { STLLoader } from 'three/addons/loaders/STLLoader.js'
import { PLYLoader } from 'three/addons/loaders/PLYLoader.js'
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js'
import { ThreeMFLoader } from 'three/addons/loaders/3MFLoader.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { jsPDF } from 'jspdf'
import { zipSync, strToU8 } from 'fflate'
Object.assign(window, {
  T: THREE,
  OrbitControls,
  STLLoader,
  PLYLoader,
  OBJLoader,
  ThreeMFLoader,
  GLTFLoader,
  jsPDF,
  zipSync,
  strToU8,
})

import { MeshBVH } from 'three-mesh-bvh'
window.MeshBVH = MeshBVH
