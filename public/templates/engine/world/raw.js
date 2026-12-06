// The engine's world manifest (Blender world contract v1.3, three.js coords) generated from plan.js: rooms with their
// collision and floors, doorways and links, corridors for the passages, every gameplay anchor and the 20 photo slots.
// Furniture that blocks walking is listed once here (FURNITURE) so its colliders and the built props always agree;
// world/rooms/*.js place their models on these same numbers.
import { ROOMS, OPENINGS, PASSAGES, SITE, PARK, FENCE, T, wallSegments, roomById, parkBenches, FORECOURT_URNS } from './plan.js';
import { MEMORY_SLOT_MAP } from '../contracts/blender-world.js';

const centre = r => r.shape === 'rect' ? [(r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2] : r.c;
const obb = (cx, cy, cz, hx, hy, hz, yaw = 0, kind = 'wall', name) => {
    const ex = Math.abs(Math.cos(yaw)) * hx + Math.abs(Math.sin(yaw)) * hz, ez = Math.abs(Math.sin(yaw)) * hx + Math.abs(Math.cos(yaw)) * hz;
    return { kind, name, min: [cx - ex, cy - hy, cz - ez], max: [cx + ex, cy + hy, cz + ez], obb: { center: [cx, cy, cz], half_extents: [hx, hy, hz], yaw } };
};
// a box along a line from (x0,z0) to (x1,z1), thickness t, height h
const along = (x0, z0, x1, z1, t, h, kind = 'wall', name) => {
    const L = Math.hypot(x1 - x0, z1 - z0); if (L < 0.05) return null;
    return obb((x0 + x1) / 2, h / 2, (z0 + z1) / 2, L / 2, h / 2, t / 2, Math.atan2(-(z1 - z0), x1 - x0), kind, name);
};
// three yaw for a box whose local x runs along (dx,dz): rotation.y = atan2(-dz, dx)

// ---------------------------------------------------------------- furniture footprints (the props are built on these)
// [room, name, x, z, half x, half z, yaw, height]
export const FURNITURE = [
    // 02 rotunda: fountain disc is added by the engine; sculptures on plinths; two lounges
    ['02', 'plinth_1', 7.8, 7.8, 0.55, 0.55, 0, 1.1], ['02', 'plinth_2', -7.8, 7.8, 0.55, 0.55, 0, 1.1], ['02', 'plinth_3', -7.8, -7.8, 0.55, 0.55, 0, 1.1],
    ['02', 'settee_NE', 8.6, -8.6, 1.1, 0.45, -Math.PI / 4, 0.9],   // long side across the (1,1) line, as its two seats
    ['01', 'console_W', -9.7, 27, 0.3, 0.75, 0, 0.9], ['01', 'console_E', 9.7, 27, 0.3, 0.75, 0, 0.9],
    ...[-4.2, 4.2].flatMap(x => [21.55, 32.45].map(z => ['01', 'urn', x, z, 0.35, 0.35, 0, 1.9])),
    ...[[-40, -20], [-64, -44]].flatMap(([x0, x1], k) => [x0 + 0.6, x1 - 0.6].flatMap(x => [-5.6, 5.6].map(z => [k ? '04' : '03', 'plinth_vase', x, z, 0.3, 0.3, 0, 1.6]))),
    ['06', 'softbox_W', -80.6, -4.4, 0.4, 0.4, 0, 2], ['06', 'softbox_E', -73.4, -4.4, 0.4, 0.4, 0, 2],
    // 03 / 04 galleries: an ottoman in the middle
    ['03', 'ottoman', -30, 0, 1.2, 0.45, 0, 0.45], ['04', 'ottoman', -54, 0, 1.2, 0.45, 0, 0.45],
    // 06 studio: dais (raised), backdrop, easels, camera
    ['06', 'backdrop', -77, -5.2, 1.6, 0.12, 0, 3], ['06', 'easel_1', -79.6, 3.4, 0.4, 0.35, 0, 1.8], ['06', 'easel_2', -77, 3.8, 0.4, 0.35, 0, 1.8], ['06', 'easel_3', -74.4, 3.4, 0.4, 0.35, 0, 1.8],
    ['06', 'camera', -81.5, 1.5, 0.35, 0.35, 0, 1.6],
    // 07 ballroom: stage (raised, east), piano, settees
    ['07', 'piano', 4.2, -43.6, 0.8, 1.3, 0, 1.0], ['07', 'settee_W1', -9.1, -44, 0.45, 1.1, 0, 0.9], ['07', 'settee_W2', -9.1, -29, 0.45, 1.1, 0, 0.9],
    ['07', 'settee_E', 9.1, -23.5, 0.45, 1.1, 0, 0.9],
    // 08 restaurant: four guest tables, the bar (the couple's table is added by the engine)
    ['08', 'table_1', -35, -42, 0.85, 0.85, 0, 0.78], ['08', 'table_2', -35, -32, 0.85, 0.85, 0, 0.78], ['08', 'table_3', -19, -42, 0.85, 0.85, 0, 0.78], ['08', 'table_4', -19, -32, 0.85, 0.85, 0, 0.78],
    // 09 gift room: rose pedestal, lectern, gift pile
    ['09', 'pedestal', 32.4, 26, 0.45, 0.45, 0, 1.2], ['09', 'lectern', 27, 21.4, 0.35, 0.3, 0, 1.15], ['09', 'gifts', 38.6, 20.2, 1, 0.8, 0, 0.8],
    // 10 terrace benches
    ['10', 'bench_1', -9, -59.9, 1.1, 0.3, 0, 0.5], ['10', 'bench_2', 0, -59.9, 1.1, 0.3, 0, 0.5], ['10', 'bench_3', 9, -59.9, 1.1, 0.3, 0, 0.5],
    // 11 garden: sundial and four benches facing it
    ['11', 'sundial', 53.4, 0, 1.85, 1.85, 0, 1], ...[45, 135, 225, 315].map((d, i) => { const a = d * Math.PI / 180; return ['11', 'bench_' + (i + 1), 53.4 + Math.cos(a) * 6.2, Math.sin(a) * 6.2, 1.1, 0.3, a, 0.5]; }),   // three yaw a: the long side runs round the circle, the seat faces the sundial
    // 12 cinema: screen wall stage, two rows of recliners (as rows), lounge
    ['12', 'screen_stage', 53.4, 31.6, 4.2, 0.6, 0, 0.6], ['12', 'row_1', 53.4, 26, 2.65, 0.45, 0, 0.9], ['12', 'row_2', 53.4, 23.4, 2.65, 0.45, 0, 0.9],
    // 13 observatory: telescope dais, desk, bookcases
    ['13', 'telescope', 29, -0.6, 0.6, 0.6, 0, 1.6], ['13', 'desk', 36.3, -4.22, 0.7, 0.45, -1.05, 0.78], ['13', 'loveseat', 25.7, 4.8, 1.1, 0.45, -Math.PI / 4, 0.9],   // under SEAT_13_01/02, facing the telescope
    // story wing (01/02/03/04/06) furnishings
    ['01', 'clock_W', -8.4, 21.3, 0.3, 0.22, 0, 2.3],
    ['01', 'clock_E', 8.4, 21.3, 0.3, 0.22, 0, 2.3],
    ['01', 'table_W', -6, 27, 0.55, 0.55, 0, 0.78],
    ['01', 'table_E', 6, 27, 0.55, 0.55, 0, 0.78],
    ['01', 'chair_W1', -6, 25.75, 0.34, 0.34, 0, 0.95],
    ['01', 'chair_W2', -6, 28.25, 0.34, 0.34, 3.141592653589793, 0.95],
    ['01', 'chair_E1', 6, 25.75, 0.34, 0.34, 0, 0.95],
    ['01', 'chair_E2', 6, 28.25, 0.34, 0.34, 3.141592653589793, 0.95],
    ['01', 'plant_SW', -9.2, 32.2, 0.32, 0.32, 0, 1.6],
    ['01', 'plant_SE', 9.2, 32.2, 0.32, 0.32, 0, 1.6],
    ['02', 'urn_1', 13.766, 5.702, 0.3, 0.3, 0, 2.1],
    ['02', 'urn_2', 5.702, 13.766, 0.3, 0.3, 0, 2.1],
    ['02', 'urn_3', -5.702, 13.766, 0.3, 0.3, 0, 2.1],
    ['02', 'urn_4', -13.766, 5.702, 0.3, 0.3, 0, 2.1],
    ['02', 'urn_5', -13.766, -5.702, 0.3, 0.3, 0, 2.1],
    ['02', 'urn_6', -5.702, -13.766, 0.3, 0.3, 0, 2.1],
    ['02', 'urn_7', 5.702, -13.766, 0.3, 0.3, 0, 2.1],
    ['02', 'urn_8', 13.766, -5.702, 0.3, 0.3, 0, 2.1],
    ['02', 'plant_1', 10.394, 10.394, 0.34, 0.34, 0, 2.4],
    ['02', 'plant_2', -10.394, 10.394, 0.34, 0.34, 0, 2.4],
    ['02', 'plant_3', -10.394, -10.394, 0.34, 0.34, 0, 2.4],
    ['02', 'plant_4', 10.394, -10.394, 0.34, 0.34, 0, 2.4],
    ['02', 'armchair_1', 9.38, -6.76, 0.36, 0.36, -2.07, 0.95],
    ['02', 'armchair_2', 6.76, -9.38, 0.36, 0.36, 0.5, 0.95],
    ['02', 'side_table', 7.61, -9.8, 0.28, 0.28, -0.7853981633974483, 0.6],
    ['02', 'tete_1_table', 10.717, 4.439, 0.27, 0.27, 0, 0.75],
    ['02', 'tete_1_chair_a', 11.108, 3.757, 0.36, 0.36, -1.897, 0.95],
    ['02', 'tete_1_chair_b', 10.511, 5.198, 0.36, 0.36, -2.03, 0.95],
    ['02', 'tete_2_table', -10.717, 4.439, 0.27, 0.27, 0, 0.75],
    ['02', 'tete_2_chair_a', -10.511, 5.198, 0.36, 0.36, 2.03, 0.95],
    ['02', 'tete_2_chair_b', -11.108, 3.757, 0.36, 0.36, 1.897, 0.95],
    ['02', 'tete_3_table', -10.717, -4.439, 0.27, 0.27, 0, 0.75],
    ['02', 'tete_3_chair_a', -11.108, -3.757, 0.36, 0.36, 1.245, 0.95],
    ['02', 'tete_3_chair_b', -10.511, -5.198, 0.36, 0.36, 1.112, 0.95],
    ['02', 'tete_4_table', 10.717, -4.439, 0.27, 0.27, 0, 0.75],
    ['02', 'tete_4_chair_a', 10.511, -5.198, 0.36, 0.36, -1.112, 0.95],
    ['02', 'tete_4_chair_b', 11.108, -3.757, 0.36, 0.36, -1.245, 0.95],
    ['03', 'pouf_1', -35, -1.95, 0.3, 0.3, 0, 0.45],
    ['03', 'pouf_2', -35, 1.95, 0.3, 0.3, 0, 0.45],
    ['03', 'pouf_3', -25, -1.95, 0.3, 0.3, 0, 0.45],
    ['03', 'pouf_4', -25, 1.95, 0.3, 0.3, 0, 0.45],
    ['03', 'vase_plinth_1', -32.5, -2.35, 0.3, 0.3, 0, 1.75],
    ['03', 'vase_plinth_2', -32.5, 2.35, 0.3, 0.3, 0, 1.75],
    ['03', 'vase_plinth_3', -27.5, -2.35, 0.3, 0.3, 0, 1.75],
    ['03', 'vase_plinth_4', -27.5, 2.35, 0.3, 0.3, 0, 1.75],
    ['03', 'bench_N1', -36, -4.2, 0.9, 0.25, 0, 0.45],
    ['03', 'bench_N2', -24, -4.2, 0.9, 0.25, 0, 0.45],
    ['03', 'bench_S1', -36, 4.2, 0.9, 0.25, 0, 0.45],
    ['03', 'bench_S2', -24, 4.2, 0.9, 0.25, 0, 0.45],
    ['03', 'gueridon_N', -30, -4.4, 0.5, 0.5, 0, 1.3],
    ['03', 'gueridon_S', -30, 4.4, 0.5, 0.5, 0, 1.3],
    ['03', 'pedestal_N1', -36, -6.4, 0.2, 0.2, 0, 1.6],
    ['03', 'pedestal_S1', -36, 6.4, 0.2, 0.2, 0, 1.6],
    ['03', 'pedestal_N2', -32, -6.4, 0.2, 0.2, 0, 1.6],
    ['03', 'pedestal_S2', -32, 6.4, 0.2, 0.2, 0, 1.6],
    ['03', 'pedestal_N3', -28, -6.4, 0.2, 0.2, 0, 1.6],
    ['03', 'pedestal_S3', -28, 6.4, 0.2, 0.2, 0, 1.6],
    ['03', 'pedestal_N4', -24, -6.4, 0.2, 0.2, 0, 1.6],
    ['03', 'pedestal_S4', -24, 6.4, 0.2, 0.2, 0, 1.6],
    ['04', 'pouf_1', -59, -1.95, 0.3, 0.3, 0, 0.45],
    ['04', 'pouf_2', -59, 1.95, 0.3, 0.3, 0, 0.45],
    ['04', 'pouf_3', -49, -1.95, 0.3, 0.3, 0, 0.45],
    ['04', 'pouf_4', -49, 1.95, 0.3, 0.3, 0, 0.45],
    ['04', 'vase_plinth_1', -56.5, -2.35, 0.3, 0.3, 0, 1.75],
    ['04', 'vase_plinth_2', -56.5, 2.35, 0.3, 0.3, 0, 1.75],
    ['04', 'vase_plinth_3', -51.5, -2.35, 0.3, 0.3, 0, 1.75],
    ['04', 'vase_plinth_4', -51.5, 2.35, 0.3, 0.3, 0, 1.75],
    ['04', 'bench_N1', -60, -4.2, 0.9, 0.25, 0, 0.45],
    ['04', 'bench_N2', -48, -4.2, 0.9, 0.25, 0, 0.45],
    ['04', 'bench_S1', -60, 4.2, 0.9, 0.25, 0, 0.45],
    ['04', 'bench_S2', -48, 4.2, 0.9, 0.25, 0, 0.45],
    ['04', 'gueridon_N', -54, -4.4, 0.5, 0.5, 0, 1.3],
    ['04', 'gueridon_S', -54, 4.4, 0.5, 0.5, 0, 1.3],
    ['04', 'pedestal_N1', -60, -6.4, 0.2, 0.2, 0, 1.6],
    ['04', 'pedestal_S1', -60, 6.4, 0.2, 0.2, 0, 1.6],
    ['04', 'pedestal_N2', -56, -6.4, 0.2, 0.2, 0, 1.6],
    ['04', 'pedestal_S2', -56, 6.4, 0.2, 0.2, 0, 1.6],
    ['04', 'pedestal_N3', -52, -6.4, 0.2, 0.2, 0, 1.6],
    ['04', 'pedestal_S3', -52, 6.4, 0.2, 0.2, 0, 1.6],
    ['04', 'pedestal_N4', -48, -6.4, 0.2, 0.2, 0, 1.6],
    ['04', 'pedestal_S4', -48, 6.4, 0.2, 0.2, 0, 1.6],
    ['06', 'armchair', -72.4, 3.3, 0.34, 0.34, -1.86, 0.95],
    ['06', 'side_table', -71.3, 4.6, 0.5, 0.25, -1.86, 0.8],
    ['06', 'plant', -83.6, -3.6, 0.32, 0.32, 0, 1.7],
    ['06', 'plant_2', -71.6, -5, 0.32, 0.32, 0, 1.7],
    ['06', 'sofa', -82.8, 4.8, 1.1, 0.45, 2.356, 0.9],
    ['06', 'coffee_table', -81.95, 3.95, 0.4, 0.4, 0, 0.5],
    // evening wing (07/08/10) furnishings
    ['07', 'settee_W3', -9.1, -24.67, 0.45, 1.1, 0, 0.9],
    ['07', 'settee_E2', 9.1, -43.3, 0.45, 1.1, 0, 0.9],
    ['07', 'sidetable_W1', -9.55, -42.45, 0.21, 0.31, 0, 0.62],
    ['07', 'sidetable_W2', -9.55, -30.55, 0.21, 0.31, 0, 0.62],
    ['07', 'sidetable_W3', -9.55, -26.2, 0.21, 0.31, 0, 0.62],
    ['07', 'sidetable_E', 9.55, -21.95, 0.21, 0.31, 0, 0.62],
    ['07', 'sidetable_E2', 9.55, -41.8, 0.21, 0.31, 0, 0.62],
    ['07', 'palm_NW', -9.3, -47.3, 0.35, 0.35, 0, 2.3],
    ['07', 'palm_NE', 9.3, -47.3, 0.35, 0.35, 0, 2.3],
    ['07', 'palm_SW', -9.3, -20.7, 0.35, 0.35, 0, 2.3],
    ['07', 'palm_SE', 9.3, -20.7, 0.35, 0.35, 0, 2.3],
    ['07', 'flowers_S1', -3, -20.55, 0.22, 0.22, 0, 1.6],
    ['07', 'flowers_S2', 3, -20.55, 0.22, 0.22, 0, 1.6],
    ['07', 'flowers_W1', -9.6, -40.1, 0.22, 0.22, 0, 1.6],
    ['07', 'flowers_W2', -9.6, -33.9, 0.22, 0.22, 0, 1.6],
    ['07', 'console_N1', -3.25, -47.775, 0.65, 0.23, 0, 0.9],
    ['07', 'console_N2', 3.25, -47.775, 0.65, 0.23, 0, 0.9],
    ['07', 'console_S1', -6.3, -20.225, 0.65, 0.23, 0, 0.9],
    ['07', 'console_S2', 6.3, -20.225, 0.65, 0.23, 0, 0.9],
    ['07', 'chair_S1', -4.6, -20.5, 0.27, 0.27, 0, 0.95],
    ['07', 'chair_S2', 4.6, -20.5, 0.27, 0.27, 0, 0.95],
    ['07', 'chair_S3', -8, -20.5, 0.27, 0.27, 0, 0.95],
    ['07', 'chair_S4', 8, -20.5, 0.27, 0.27, 0, 0.95],
    ['07', 'chair_W1', -9.5, -32.9, 0.27, 0.27, 0, 0.95],
    ['07', 'chair_W2', -9.5, -32.15, 0.27, 0.27, 0, 0.95],
    ['07', 'torchere_1', 6.45, -40.5, 0.25, 0.25, 0, 2.1],
    ['07', 'torchere_2', 6.45, -27.5, 0.25, 0.25, 0, 2.1],
    ['07', 'stage_step_1', 7, -34, 0.2, 6, 0, 0.267],
    ['07', 'stage_step_2', 7.4, -34, 0.2, 6, 0, 0.533],
    ['08', 'bar', -38.85, -37, 1.15, 5.4, 0, 1.1],
    ['08', 'table_d1', -30.8, -43.2, 0.85, 0.85, 0, 0.78],
    ['08', 'table_d2', -23.2, -43.2, 0.85, 0.85, 0, 0.78],
    ['08', 'table_d3', -30.8, -30.8, 0.85, 0.85, 0, 0.78],
    ['08', 'table_d4', -23.2, -30.8, 0.85, 0.85, 0, 0.78],
    ['08', 'table_d5', -15.3, -43.4, 0.85, 0.85, 0, 0.78],
    ['08', 'table_d6', -15.3, -30.6, 0.85, 0.85, 0, 0.78],
    ['08', 'rose_pedestal_W', -29.15, -45.5, 0.22, 0.22, 0, 1.3],
    ['08', 'rose_pedestal_E', -24.85, -45.5, 0.22, 0.22, 0, 1.3],
    ['08', 'palm_NW', -39.45, -45.45, 0.35, 0.35, 0, 2.2],
    ['08', 'palm_SW', -39.45, -28.55, 0.35, 0.35, 0, 2.2],
    ['08', 'palm_NE', -14.55, -45.45, 0.35, 0.35, 0, 2.2],
    ['08', 'palm_SE', -14.55, -28.55, 0.35, 0.35, 0, 2.2],
    ['10', 'planter_1', -3.25, -49.35, 0.43, 0.43, 0, 1],
    ['10', 'planter_2', 3.25, -49.35, 0.43, 0.43, 0, 1],
    ['10', 'planter_3', -11.5, -49.35, 0.43, 0.43, 0, 1],
    ['10', 'planter_4', 11.5, -49.35, 0.43, 0.43, 0, 1],
    ['10', 'planter_5', -15.2, -52, 0.43, 0.43, 0, 1],
    ['10', 'planter_6', 15.2, -52, 0.43, 0.43, 0, 1],
    ['10', 'festoon_1', -13.5, -60.3, 0.17, 0.17, 0, 4.3],
    ['10', 'festoon_2', 13.5, -60.3, 0.17, 0.17, 0, 4.3],
    ['10', 'festoon_3', 13.5, -49.6, 0.17, 0.17, 0, 4.3],
    ['10', 'festoon_4', -13.5, -49.6, 0.17, 0.17, 0, 4.3],
    ['10', 'cafe_W', -12.3, -57.3, 1, 0.45, 0, 0.95],
    ['10', 'cafe_E', 12.3, -57.3, 1, 0.45, 0, 0.95],
    ['10', 'cafe_SW', -9.6, -51.8, 1, 0.45, 0, 0.95],
    ['10', 'cafe_SE', 9.6, -51.8, 1, 0.45, 0, 0.95],
    // intimate wing (09/11/12/13) furnishings
    ['09', 'candelabra_1', 30.5, 27.4, 0.22, 0.22, 0, 1.7],
    ['09', 'candelabra_2', 34.3, 27.4, 0.22, 0.22, 0, 1.7],
    ['09', 'candelabra_3', 28.4, 22.6, 0.22, 0.22, 0, 1.7],
    ['09', 'candelabra_4', 36.4, 22.4, 0.22, 0.22, 0, 1.7],
    ['09', 'candelabra_5', 25.3, 29.5, 0.22, 0.22, 0, 1.7],
    ['09', 'loveseat', 25.2, 24.4, 0.43, 1.0, 0, 1],
    ['09', 'rose_urn_1', 25.1, 22.85, 0.3, 0.3, 0, 1.1],
    ['09', 'rose_urn_2', 25.1, 25.95, 0.3, 0.3, 0, 1.1],
    ['09', 'rose_urn_3', 29.9, 29.7, 0.3, 0.3, 0, 1.1],
    ['09', 'rose_urn_4', 34.9, 29.7, 0.3, 0.3, 0, 1.1],
    ['09', 'gifts_2', 38.9, 29.1, 0.8, 0.7, 0, 0.75],
    ['11', 'bed_1', 55.95, 2.55, 1.5, 0.8, 0.79, 0.5],
    ['11', 'bed_2', 50.85, 2.55, 1.5, 0.8, 2.36, 0.5],
    ['11', 'bed_3', 50.85, -2.55, 1.5, 0.8, 3.93, 0.5],
    ['11', 'bed_4', 55.95, -2.55, 1.5, 0.8, 5.5, 0.5],
    ['11', 'rose_standard_1', 59.41, 2.19, 0.32, 0.32, 0, 2],
    ['11', 'rose_standard_2', 55.59, 6.01, 0.32, 0.32, 0, 2],
    ['11', 'rose_standard_3', 51.21, 6.01, 0.32, 0.32, 0, 2],
    ['11', 'rose_standard_4', 47.39, 2.19, 0.32, 0.32, 0, 2],
    ['11', 'rose_standard_5', 47.39, -2.19, 0.32, 0.32, 0, 2],
    ['11', 'rose_standard_6', 51.21, -6.01, 0.32, 0.32, 0, 2],
    ['11', 'rose_standard_7', 55.59, -6.01, 0.32, 0.32, 0, 2],
    ['11', 'rose_standard_8', 59.41, -2.19, 0.32, 0.32, 0, 2],
    ['11', 'pergola_col_1', 61.44, 3.33, 0.17, 0.17, 0, 2.7],
    ['11', 'pergola_col_2', 60.3, 5.3, 0.17, 0.17, 0, 2.7],
    ['11', 'pergola_col_3', 58.7, 6.9, 0.17, 0.17, 0, 2.7],
    ['11', 'pergola_col_4', 56.73, 8.04, 0.17, 0.17, 0, 2.7],
    ['11', 'pergola_col_5', 50.07, 8.04, 0.17, 0.17, 0, 2.7],
    ['11', 'pergola_col_6', 48.1, 6.9, 0.17, 0.17, 0, 2.7],
    ['11', 'pergola_col_7', 46.5, 5.3, 0.17, 0.17, 0, 2.7],
    ['11', 'pergola_col_8', 45.36, 3.33, 0.17, 0.17, 0, 2.7],
    ['11', 'pergola_col_9', 45.36, -3.33, 0.17, 0.17, 0, 2.7],
    ['11', 'pergola_col_10', 46.5, -5.3, 0.17, 0.17, 0, 2.7],
    ['11', 'pergola_col_11', 48.1, -6.9, 0.17, 0.17, 0, 2.7],
    ['11', 'pergola_col_12', 50.07, -8.04, 0.17, 0.17, 0, 2.7],
    ['11', 'pergola_col_13', 52.26, -8.63, 0.17, 0.17, 0, 2.7],
    ['11', 'pergola_col_14', 54.54, -8.63, 0.17, 0.17, 0, 2.7],
    ['11', 'pergola_col_15', 56.73, -8.04, 0.17, 0.17, 0, 2.7],
    ['11', 'pergola_col_16', 58.7, -6.9, 0.17, 0.17, 0, 2.7],
    ['11', 'pergola_col_17', 60.3, -5.3, 0.17, 0.17, 0, 2.7],
    ['11', 'pergola_col_18', 61.44, -3.33, 0.17, 0.17, 0, 2.7],
    ['12', 'sofa', 60.31, 20.41, 1, 0.43, -1.05, 1],
    ['12', 'tea_table', 59.68, 20.77, 0.42, 0.42, 0, 0.55],
    ['12', 'sofa_lamp_table', 61.16, 21.54, 0.24, 0.24, -1.05, 1],
    ['12', 'palm_1', 57.63, 17.08, 0.32, 0.32, 0, 1.5],
    ['12', 'palm_2', 49.17, 17.08, 0.32, 0.32, 0, 1.5],
    ['12', 'palm_3', 48.6, 30.5, 0.32, 0.32, 0, 1.5],
    ['12', 'palm_4', 58.2, 30.5, 0.32, 0.32, 0, 1.5],
    ['12', 'popcorn_table', 46.11, 20.19, 0.62, 0.25, 1.05, 1],
    ['12', 'stanchions', 53.4, 30.4, 3.0, 0.2, 0, 1],
    ['13', 'desk_chair', 35.63, -3.83, 0.26, 0.26, 0, 0.95],
    ['13', 'armillary', 23.6, -4.3, 0.4, 0.4, 0, 1.75],
    ['13', 'bookcase_1', 37.37, 3.02, 0.52, 0.21, -2.09, 2.6],
    ['13', 'bookcase_2', 35.8, 5.74, 0.52, 0.21, -2.09, 2.6],
    ['13', 'bookcase_3', 30.57, 8.76, 0.52, 0.21, -3.14, 2.6],
    ['13', 'bookcase_4', 27.43, 8.76, 0.52, 0.21, -3.14, 2.6],
    ['13', 'bookcase_5', 22.2, 5.74, 0.52, 0.21, 2.09, 2.6],
    ['13', 'bookcase_6', 20.63, 3.02, 0.52, 0.21, 2.09, 2.6],
    ['13', 'floor_globe', 32.8, 6.58, 0.4, 0.4, 0, 1.3],
    ['13', 'armchair_1', 29.78, 7.45, 0.42, 0.42, -3.14, 1.2],
    ['13', 'armchair_2', 28.22, 7.45, 0.42, 0.42, -3.14, 1.2],
    ['13', 'chair_table', 29, 7.75, 0.27, 0.27, 0, 0.6],
    ['13', 'palm_1', 24.8, -7.27, 0.32, 0.32, 0, 1.5],
    ['13', 'palm_2', 33.2, -7.27, 0.32, 0.32, 0, 1.5],
];
// raised walkable floors: [room, x0, z0, x1, z1, height] or circle [room, 'c', x, z, r, height]
const RAISED = [['07', 7.6, -40, 10, -28, 0.8], ['06', 'c', -77, -2.2, 2, 0.3], ['13', 'c', 29, 0, 2.3, 0.25], ['12', 47, 22.2, 59.8, 24.6, 0.0]];

// ---------------------------------------------------------------- anchors
const A = (id, kind, room, pos, face, extra = {}) => ({ id, version: '1.3', kind, room, position_three: pos, facing_three: [face[0], 0, face[1]], ...extra });
// where you stand before sitting: 0.85 m in front (clear of a 0.45 m deep seat plus the body radius), or beside the seat
// for chairs at a table and benches against the terrace rail (side: signed distance to the sitter's left (+) or right (-))
const seat = (id, room, x, z, face, extra = {}, side = 0) => A(id, 'seat', room, [x, 0.47, z], face, {
    approach_three: side ? [x - face[1] * side * Math.abs(side), 0, z + face[0] * side * Math.abs(side)] : [x + face[0] * 0.85, 0, z + face[1] * 0.85], contact: { hips_three: [x, 0.47, z] }, ...extra });
function anchors() {
    const out = [
        A('SPAWN_01', 'spawn', '01', [0, 0, 28.5], [0, -1]),
        // ballroom
        A('DANCE_Center', 'dance', '07', [0, 0, -34], [0, -1]), A('DANCE_A', 'dance', '07', [-0.45, 0, -34], [1, 0]), A('DANCE_B', 'dance', '07', [0.45, 0, -34], [-1, 0]),
        A('PIANO_01', 'piano', '07', [4.2, 0.5, -41.9], [0, -1], { approach_three: [4.2, 0, -41.2], contact: { hips_three: [4.2, 0.5, -41.9] } }),
        seat('SEAT_07_01', '07', -9.1, -44.5, [1, 0]), seat('SEAT_07_02', '07', -9.1, -43.5, [1, 0]), seat('SEAT_07_03', '07', -9.1, -29.5, [1, 0]), seat('SEAT_07_04', '07', -9.1, -28.5, [1, 0]),
        seat('SEAT_07_05', '07', 9.1, -24, [-1, 0]), seat('SEAT_07_06', '07', 9.1, -23, [-1, 0]),
        // rotunda: sculptures face the centre, one lounge
        ...[[7.8, 7.8], [-7.8, 7.8], [-7.8, -7.8]].map(([x, z], i) => { const n = Math.hypot(x, z), f = [-x / n, -z / n];
            return A(`SCULPTURE_0${i + 1}`, 'sculpture', '02', [x, 1.6, z], f, { approach_three: [x + f[0] * 1.8, 0, z + f[1] * 1.8] }); }),
        seat('SEAT_02_01', '02', 8.95, -8.25, [-Math.SQRT1_2, Math.SQRT1_2]), seat('SEAT_02_02', '02', 8.25, -8.95, [-Math.SQRT1_2, Math.SQRT1_2]),
        // galleries: ottoman seats facing the north wall
        seat('SEAT_03_01', '03', -30.5, -0.05, [0, -1]), seat('SEAT_03_02', '03', -29.5, -0.05, [0, -1]),
        seat('SEAT_04_01', '04', -54.5, -0.05, [0, -1]), seat('SEAT_04_02', '04', -53.5, -0.05, [0, -1]),
        // portrait studio: the couple on the dais facing the easels (south), painters behind the easels
        A('PORTRAIT_Date_A', 'portrait_sitter', '06', [-77.5, 0.3, -2.2], [0, 1], { partner: 'PORTRAIT_Date_B', approach_three: [-77.5, 0.3, -1.2] }),
        A('PORTRAIT_Date_B', 'portrait_sitter', '06', [-76.5, 0.3, -2.2], [0, 1], { partner: 'PORTRAIT_Date_A', approach_three: [-76.5, 0.3, -1.2] }),
        A('PORTRAIT_Model_Seat', 'portrait_model', '06', [-77, 0.3, -2.6], [0, 1], { approach_three: [-77, 0.3, -1.4] }),
        ...[-79.6, -77, -74.4].flatMap((x, i) => [A(`PORTRAIT_Easel_0${i + 1}`, 'portrait_easel', '06', [x, 1.2, i === 1 ? 3.8 : 3.4], [0, -1]),
            A(`PORTRAIT_Painter_0${i + 1}`, 'portrait_painter', '06', [x, 0, (i === 1 ? 3.8 : 3.4) + 0.8], [0, -1])]),
        // gift room
        A('GIFT_Rose', 'gift', '09', [32.4, 1.25, 26], [0, 1], { approach_three: [32.4, 0, 24.6] }),
        A('LETTER_Lectern', 'letter', '09', [27, 1.1, 21.4], [0, 1], { approach_three: [27, 0, 22.3] }),
        A('LETTER_Reader', 'letter_reader', '09', [27, 0, 22.3], [0, -1], { approach_three: [27, 0, 22.3] }),
        // terrace benches look at the lake
        ...[-9, 0, 9].flatMap((x, i) => [seat(`SEAT_10_0${2 * i + 1}`, '10', x - 0.5, -59.8, [0, -1], {}, -1), seat(`SEAT_10_0${2 * i + 2}`, '10', x + 0.5, -59.8, [0, -1], {}, 1)]),
        // garden benches face the sundial
        ...[45, 135, 225, 315].flatMap((d, i) => { const a = d * Math.PI / 180, cx = 53.4 + Math.cos(a) * 6.3, cz = Math.sin(a) * 6.3, f = [-Math.cos(a), -Math.sin(a)], t = [-f[1], f[0]];
            return [seat(`SEAT_11_${2 * i + 1}`, '11', cx + t[0] * 0.5, cz + t[1] * 0.5, f), seat(`SEAT_11_${2 * i + 2}`, '11', cx - t[0] * 0.5, cz - t[1] * 0.5, f)]; }),
        // cinema: two rows of six, facing the screen (south)
        ...[25.6, 23.0].flatMap((z, r) => [0, 1, 2, 3, 4, 5].map(k => seat(`SEAT_Cinema_R${r + 1}_${k + 1}`, '12', 51.275 + k * 0.85, z, [0, 1]))),
        // observatory
        A('TELESCOPE_01', 'telescope', '13', [29, 1.6, -0.6], [0, -1], { approach_three: [29, 0.25, 0.9] }),
        seat('SEAT_13_01', '13', 25.2, 4.4, [Math.SQRT1_2, -Math.SQRT1_2]), seat('SEAT_13_02', '13', 26.2, 5.2, [Math.SQRT1_2, -Math.SQRT1_2]),
    ];
    // restaurant guest tables: the table and four chairs round it; the tables for two (table_d*) have chairs north and south only
    FURNITURE.filter(f => f[0] === '08' && /^table_/.test(f[1])).forEach(([, name, x, z]) => {
        const id = 'DINE_' + name; out.push(A(id, 'table', '08', [x, 0.78, z], [0, 1]));
        (/^table_d/.test(name) ? [[0, 1], [0, -1]] : [[1, 0], [-1, 0], [0, 1], [0, -1]]).forEach(([dx, dz], k) => out.push(seat(`SEAT_Dine_${name}_${k}`, '08', x + dx * 1.05, z + dz * 1.05, [-dx, -dz], { kind: 'dine', table: id, seat: 'dine' }, /^table_d/.test(name) && x > -27 ? -1.2 : 1.2)));   // side-step approach toward the room, never into the east wall
    });
    return out;
}

// ---------------------------------------------------------------- photo slots: 10 per gallery, 5 on each long wall
function photoSlots() {
    const out = [];
    for (const id of ['03', '04']) {
        const r = roomById(id), xs = [0, 1, 2, 3, 4].map(k => r.x0 + 2 + k * 4);
        xs.forEach((x, k) => out.push({ id: `PHOTO_SLOT_${id}_${String(k + 1).padStart(2, '0')}`, room: id, position_three: [x, 2.9, r.z0 + 0.02], facing_three: [0, 0, 1], yaw: 0, width: 1.9, height: 1.4 }));
        xs.forEach((x, k) => out.push({ id: `PHOTO_SLOT_${id}_${String(k + 6).padStart(2, '0')}`, room: id, position_three: [x, 2.9, r.z1 - 0.02], facing_three: [0, 0, -1], yaw: Math.PI, width: 1.9, height: 1.4 }));
    }
    for (const s of out) { const i = MEMORY_SLOT_MAP.indexOf(s.id); if (i >= 0) { s.role = 'memory'; s.memory_index = i; } else s.role = 'decor'; }
    return out;
}

// ---------------------------------------------------------------- the world
export function buildRaw() {
    const segs = wallSegments(), rooms = [], byRoom = new Map();
    const push = (rid, b) => { if (b) (byRoom.get(rid) || byRoom.set(rid, []).get(rid)).push(b); };
    // walls: one box per solid run at walking height (windows above 0.8 m stay solid)
    for (const s of segs) {
        const L = Math.hypot(s.x1 - s.x0, s.z1 - s.z0), tx = (s.x1 - s.x0) / L, tz = (s.z1 - s.z0) / L;
        const cuts = s.openings.filter(o => o.sill < 0.5).map(o => [o.u - o.w / 2, o.u + o.w / 2]); let u = 0; const runs = [];
        for (const [a, b] of cuts) { if (a > u + 0.02) runs.push([u, a]); u = Math.max(u, b); } if (L > u + 0.02) runs.push([u, L]);
        const rid = s.passage ? PASSAGES.find(p => 'P' + p.from + p.to === s.room).from : s.room;
        for (const [a, b] of runs) push(rid, along(s.x0 + tx * a, s.z0 + tz * a, s.x0 + tx * b, s.z0 + tz * b, T, 3, 'wall', s.room));
    }
    for (const [rid, name, x, z, hx, hz, yaw, h] of FURNITURE) push(rid, obb(x, h / 2, z, hx, h / 2, hz, yaw, 'furniture', name));
    // terrace balustrade (stairs open in the side walls), garden hedge (gates open)
    { const t = SITE.terrace, sz = t.steps[0][1];
        [[t.x0, t.z0, t.x1, t.z0], [t.x0, t.z0, t.x0, sz - 1.7], [t.x0, sz + 1.7, t.x0, t.z1], [t.x1, t.z0, t.x1, sz - 1.7], [t.x1, sz + 1.7, t.x1, t.z1]].forEach(l => push('10', along(...l, 0.4, 1.1, 'balustrade'))); }
    { const g = SITE.garden, n = 48, gate = a => g.gates.some(d => Math.abs(Math.atan2(Math.sin(a - d * Math.PI / 180), Math.cos(a - d * Math.PI / 180))) < 0.2);
        for (let k = 0; k < n; k++) { const a0 = k / n * Math.PI * 2, a1 = (k + 1) / n * Math.PI * 2; if (gate((a0 + a1) / 2)) continue;
            push('11', along(g.c[0] + Math.cos(a0) * g.r, g.c[1] + Math.sin(a0) * g.r, g.c[0] + Math.cos(a1) * g.r, g.c[1] + Math.sin(a1) * g.r, 0.8, 1.2, 'hedge')); } }
    // grounds: fence, lake shore, pond, pools, forecourt fountain, portico columns, tree trunks
    { const F = FENCE; [[F.x0, F.z0, F.x1, F.z0], [F.x1, F.z0, F.x1, F.z1], [F.x1, F.z1, F.x0, F.z1], [F.x0, F.z1, F.x0, F.z0]].forEach(l => push('00', along(...l, 1, 3, 'fence')));
        const sh = PARK.shore.filter(([, z]) => z > -90); for (let i = 1; i < sh.length; i++) push('00', along(...sh[i - 1], ...sh[i], 1, 2, 'water'));
        const pd = PARK.pond.pts; for (let i = 0; i < pd.length; i++) push('00', along(...pd[i], ...pd[(i + 1) % pd.length], 0.8, 1, 'water'));
        for (const p of SITE.pools) push('00', obb((p.x0 + p.x1) / 2, 0.3, (p.z0 + p.z1) / 2, (p.x1 - p.x0) / 2 + 0.4, 0.3, (p.z1 - p.z0) / 2 + 0.4, 0, 'water'));
        const f = SITE.fountain; for (let i = 0; i < 4; i++) push('00', obb(f.c[0], 0.4, f.c[1], (f.r + 0.4) * Math.cos(Math.PI / 8), 0.4, (f.r + 0.4) * Math.sin(Math.PI / 8), i * Math.PI / 4, 'water'));
        const p = SITE.portico; for (let k = 0; k < p.cols; k++) { const x = p.x0 + 0.6 + k * (p.x1 - p.x0 - 1.2) / (p.cols - 1); push('00', obb(x, 2, p.z1 - 0.7, 0.45, 2, 0.45, 0, 'column')); }
        for (const [x, z] of FORECOURT_URNS) push('00', obb(x, 0.9, z, 0.4, 0.9, 0.4, 0, 'furniture', 'urn'));
        for (const b of parkBenches()) push('00', obb(b.x, 0.5, b.z, 0.98, 0.5, 0.3, b.yaw, 'furniture', 'bench')); }
    // rooms
    for (const r of ROOMS) {
        const [cx, cz] = centre(r), round = r.shape !== 'rect';
        const dia = r.shape === 'circle' ? 2 * r.r : round ? 2 * r.a / Math.cos(Math.PI / r.n) : 0;
        const raised = RAISED.filter(a => a[0] === r.id).map(a => a[1] === 'c' ? { shape: 'circle', center_three: [a[2], 0, a[3]], radius: a[4], height: a[5] }
            : { shape: 'box', min: [a[1], 0, a[2]], max: [a[3], 0, a[4]], height: a[5] }).filter(a => a.height > 0);
        rooms.push({ id: r.id, name: r.name, shape: round ? 'round' : 'rect', centre_three: [cx, 0, cz], size: round ? { diameter: dia } : [r.x1 - r.x0, r.z1 - r.z0],
            ceiling: r.open ? 0 : r.h, open_air: !!r.open, collision: byRoom.get(r.id) || [], nav: { floor: 0, raised }, lighting: { preset: r.open ? 'open_air' : 'interior' } });
    }
    // doorways and links
    const doorways = [], links = PASSAGES.map(p => ({ from: p.from, to: p.to }));
    for (const o of OPENINGS) {
        const s = segs.find(q => q.room === o.room && q.openings.some(x => x.to === o.to && Math.abs(x.u - (((o.at[0] - q.x0) * (q.x1 - q.x0) + (o.at[1] - q.z0) * (q.z1 - q.z0)) / Math.hypot(q.x1 - q.x0, q.z1 - q.z0))) < 0.05));
        const n = s ? [s.nx, s.nz] : [0, 1];
        doorways.push({ room: o.room, position_three: [o.at[0], 0, o.at[1]], outward_three: [-n[0], 0, -n[1]], width: o.kind === 'french' ? 3.2 : 4.4, height: o.kind === 'french' ? 4.6 : 5.6 });
        if (!links.some(l => l.from === o.room && l.to === o.to || l.from === o.to && l.to === o.room)) links.push({ from: o.room, to: o.to });
    }
    // corridors: each passage is a short vaulted corridor (its floor and its two side walls)
    const corridors = PASSAGES.map(p => ({ id: `C_${p.from}_${p.to}`, from: p.from, to: p.to,
        start_three: p.ax === 'x' ? [p.x0, 0, (p.z0 + p.z1) / 2] : [(p.x0 + p.x1) / 2, 0, p.z0], end_three: p.ax === 'x' ? [p.x1, 0, (p.z0 + p.z1) / 2] : [(p.x0 + p.x1) / 2, 0, p.z1],
        nav: { floor: 0, area: { center: [(p.x0 + p.x1) / 2, -0.1, (p.z0 + p.z1) / 2], half_extents: [(p.x1 - p.x0) / 2 + 0.3, 0.1, (p.z1 - p.z0) / 2 + 0.3], yaw: 0 } },
        collision: { boxes: (byRoom.get(p.from) || []).filter(b => b.name === 'P' + p.from + p.to) } }));
    return { version: '1.3', units: 'metres', source: 'code', rooms, doorways, links, anchors: anchors(), photo_slots: photoSlots(), corridors };
}
