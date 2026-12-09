// Colony 7 — real-world model scale (DATA ONLY).
// The packs ship at different units (Kenney ≈ 1 tile, Quaternius ≈ metres).
// Every model is normalised at load time: footprint centred on its pivot,
// base on y = 0, then scaled by the factor below so 1 unit = 1 metre.
// Reference: a colonist is AVATAR_HEIGHT (config.ts) tall, about 2.2 m.

export const MODEL_SCALE: Record<string, number> = {
  // Nature Kit (tiny source units)
  'models/nature-kit/tree_default.glb': 3.6, // ~6.2 m
  'models/nature-kit/tree_detailed.glb': 4.2, // ~5.6 m
  'models/nature-kit/tree_oak.glb': 4.4, // ~5.4 m
  'models/nature-kit/plant_bushLarge.glb': 4.5, // ~1.1 m tall
  'models/nature-kit/plant_bushSmall.glb': 3.5, // ~0.7 m
  'models/nature-kit/grass_leafs.glb': 3, // ~0.4 m
  'models/nature-kit/flower_redA.glb': 2.5,
  'models/nature-kit/flower_yellowA.glb': 2.5,
  'models/nature-kit/flower_purpleA.glb': 2.5,
  'models/nature-kit/pot_small.glb': 2.8, // ~0.75 m planter
  'models/nature-kit/fence_simple.glb': 3, // 3 m long, ~1 m tall
  'models/nature-kit/fence_corner.glb': 3,
  'models/nature-kit/crops_cornStageC.glb': 1.6, // ~2 m corn
  'models/nature-kit/crops_wheatStageB.glb': 1.8,
  'models/nature-kit/crops_dirtRow.glb': 3,
  'models/nature-kit/rock_largeA.glb': 3,
  'models/nature-kit/rock_smallA.glb': 3,

  // Quaternius Ultimate Space Kit (already ≈ metres)
  'models/quaternius/Building_L.glb': 1.8, // 14 × 14 m, ~7.8 m tall
  'models/quaternius/House_Long.glb': 1.8, // 7 × 14 m
  'models/quaternius/House_Cylinder.glb': 1.4, // ~7.8 m wide pod
  'models/quaternius/House_Open.glb': 1.5, // 6 × 6 m
  'models/quaternius/House_OpenBack.glb': 1.5,
  'models/quaternius/House_Single.glb': 1.5,
  'models/quaternius/GeodesicDome.glb': 1.1, // ~9.4 m dome
  'models/quaternius/Roof_Antenna.glb': 1.8, // matches Building_L
  'models/quaternius/Roof_Radar.glb': 1.8, // matches Building_L
  'models/quaternius/Roof_VentL.glb': 1.8, // matches House_Long
  'models/quaternius/Roof_VentR.glb': 1.8,
  'models/quaternius/Pickup_Crate.glb': 1.2,
  'models/quaternius/Rock_1.glb': 1,
  'models/quaternius/Rock_2.glb': 1,
  'models/quaternius/Rover_1.glb': 0.5,
  'models/quaternius/Mech_FinnTheFrog.glb': 0.4, // ~1.2 m frog mech
  'models/quaternius/Mech_FernandoTheFlamingo.glb': 0.35, // ~1.2 m flamingo mech
  'models/quaternius/Mech_RaeTheRedPanda.glb': 0.4, // ~1.2 m red-panda mech
  'models/quaternius/Enemy_Small.glb': 0.5, // ~1.2 m spider bot
  'models/quaternius/SolarPanel_Structure.glb': 1.6,
  'models/quaternius/SolarPanel_Ground.glb': 2,

  // Kenney Space Kit (1 source unit ≈ 1 tile)
  'models/space-kit/hangar_largeA.glb': 6, // 12 × 18 m, 6 m tall
  'models/space-kit/hangar_roundB.glb': 5, // round tower mass, verify on device
  'models/space-kit/hangar_smallA.glb': 6, // 12 × 12 m
  'models/space-kit/hangar_roundGlass.glb': 5, // 16 × 14 m greenhouse
  'models/space-kit/machine_barrel.glb': 3.5,
  'models/space-kit/machine_barrelLarge.glb': 6, // ~3.6 m tank
  'models/space-kit/machine_generatorLarge.glb': 5,
  'models/space-kit/machine_wireless.glb': 4,
  'models/space-kit/pipe_corner.glb': 4,
  'models/space-kit/pipe_straight.glb': 4,
  'models/space-kit/platform_large.glb': 6,
  'models/space-kit/satelliteDish_large.glb': 6, // ~4.9 m dish
  'models/space-kit/rocks_smallA.glb': 4,
  'models/space-kit/crater.glb': 10, // ~20 m bowl, verify on device
  'models/space-kit/craterLarge.glb': 14, // ~30 m bowl, verify on device
  'models/space-kit/rock_largeA.glb': 4,
  'models/space-kit/rock_largeB.glb': 4,
  'models/space-kit/rover.glb': 6,

  // Kenney Space Station Kit (furniture scale)
  'models/space-station-kit/balcony-floor-center.glb': 3,
  'models/space-station-kit/balcony-rail-center.glb': 3,
  'models/space-station-kit/bed-single.glb': 2,
  'models/space-station-kit/chair-armrest.glb': 1.7,
  'models/space-station-kit/computer.glb': 1.8,
  'models/space-station-kit/container-flat.glb': 2.5,
  'models/space-station-kit/container-tall.glb': 2.5,
  'models/space-station-kit/container-wide.glb': 2.5,
  'models/space-station-kit/display-wall-wide.glb': 5, // 3 m town board
  'models/space-station-kit/table-large.glb': 1.9,
  'models/space-station-kit/table.glb': 1.9,

  // KayKit Space Base Bits FREE (source units ~ metres; §6.1 FINAL).
  // Per-placement `scale` in town.ts replaces these where a building rescales
  // a shared piece (shop pod 4.5 vs hab-c pod 5). Defaults = pod scale.
  'models/kaykit/basemodule_E.glb': 7,
  'models/kaykit/lights.glb': 5,
  'models/kaykit/basemodule_D.glb': 5.5,
  'models/kaykit/roofmodule_base.glb': 5.5,
  'models/kaykit/basemodule_A.glb': 5,
  'models/kaykit/roofmodule_solarpanels.glb': 5,
  'models/kaykit/basemodule_B.glb': 5,
  'models/kaykit/roofmodule_cargo_A.glb': 5,
  'models/kaykit/basemodule_C.glb': 5,
  'models/kaykit/roofmodule_cargo_B.glb': 5,
  'models/kaykit/roofmodule_cargo_C.glb': 5,
  'models/kaykit/basemodule_garage.glb': 5.5,
  'models/kaykit/spacetruck.glb': 5,
  'models/kaykit/cargo_A.glb': 4,
  'models/kaykit/solarpanel.glb': 6,
  'models/kaykit/windturbine_tall.glb': 5,
  'models/kaykit/cargodepot_A.glb': 6,
  'models/kaykit/cargo_A_stacked.glb': 4,
  'models/kaykit/cargo_B_packed.glb': 4,
  'models/kaykit/cargodepot_B.glb': 5,
  'models/kaykit/containers_A.glb': 5,
  'models/kaykit/containers_B.glb': 5,
  'models/kaykit/containers_C.glb': 5,
  'models/kaykit/containers_D.glb': 5,
};

/** Blob shadow radius (metres) for scatter props; 0 = no blob. */
export function blobRadiusFor(model: string): number {
  if (model.includes('tree_')) return 2.4;
  if (model.includes('bushLarge')) return 1.1;
  if (model.includes('bushSmall')) return 0.8;
  if (model.includes('Rock_')) return 1.8;
  if (model.includes('rock_')) return 1.1;
  if (model.includes('satelliteDish')) return 2.4;
  if (model.includes('pot_small')) return 0.5;
  return 0;
}
