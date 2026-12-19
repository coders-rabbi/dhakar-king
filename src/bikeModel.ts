import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { model } from "./assets";
import { scene } from "./scene";

// বাইক ও চালক (public/models/)
// cop = পুলিশের চালক (cop, cop_stop মডেল); নইলে খেলোয়াড় মেয়ে রাইডার (rider, rider_stop)
export function bikeModel(recolor: Record<string, string> = {}, cop = false) {
  const root = new TransformNode("bikeRoot", scene);
  model("bike", root, recolor);
  model(cop ? "cop" : "rider", root, recolor).name = "rider";
  const stopped = model(cop ? "cop_stop" : "rider_stop", root, recolor);
  stopped.name = "rider_stop";
  stopped.setEnabled(false);
  model("rider_hands", root, recolor).setEnabled(false); // চালকের চোখে ভিউতে হ্যান্ডেল ধরা দুই হাত
  return root;
}

// থেমে থাকলে চালক বাম পা মাটিতে নামায়; hidden = চালক না দেখানো (চালকের চোখে ভিউ), তখন শুধু হ্যান্ডেলে হাত
// empty = বাইকে কেউ নেই (চালক নেমে হাঁটছে)
export function footDown(root: TransformNode, down: boolean, hidden = false, empty = false) {
  for (const part of root.getChildren()) {
    if (part.name === "rider") part.setEnabled(!empty && !down && !hidden);
    if (part.name === "rider_stop") part.setEnabled(!empty && down && !hidden);
    if (part.name === "rider_hands") part.setEnabled(!empty && hidden);
  }
}
