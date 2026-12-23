import { MaterialSpec, MaterialType } from './types';

export const MATERIALS: Record<MaterialType, MaterialSpec> = {
  road: {
    id: 'road',
    name: 'Fahrbahn',
    shortDesc: 'Tragende Straße',
    hotkey: '1',
    costPerMeter: 200,
    density: 32,
    maxLength: 2.6,
    minLength: 0.45,
    maxTension: 28000,
    maxCompression: 26000,
    compliance: 0.0000011,
    tensionOnly: false,
    color: '#3f4954',
    strokeWidth: 7,
  },
  wood: {
    id: 'wood',
    name: 'Holz',
    shortDesc: 'Leicht & günstig',
    hotkey: '2',
    costPerMeter: 100,
    density: 14,
    maxLength: 2.8,
    minLength: 0.45,
    maxTension: 22000,
    maxCompression: 20000,
    compliance: 0.0000016,
    tensionOnly: false,
    color: '#b87a3d',
    strokeWidth: 5,
  },
  steel: {
    id: 'steel',
    name: 'Stahl',
    shortDesc: 'Extrem belastbar',
    hotkey: '3',
    costPerMeter: 350,
    density: 46,
    maxLength: 4.4,
    minLength: 0.45,
    maxTension: 56000,
    maxCompression: 52000,
    compliance: 0.00000035,
    tensionOnly: false,
    color: '#5c7388',
    strokeWidth: 6.5,
  },
  cable: {
    id: 'cable',
    name: 'Seil',
    shortDesc: 'Nur auf Zug',
    hotkey: '4',
    costPerMeter: 140,
    density: 5,
    maxLength: 8.5,
    minLength: 0.5,
    maxTension: 44000,
    maxCompression: Number.POSITIVE_INFINITY,
    compliance: 0.0000014,
    tensionOnly: true,
    color: '#2c3e4f',
    strokeWidth: 2.8,
  },
};

export const MATERIAL_ORDER: MaterialType[] = ['road', 'wood', 'steel', 'cable'];

export interface HydraulicSpec {
  id: 'hydraulic';
  name: string;
  shortDesc: string;
  hotkey: string;
  baseCost: number;
  costPerMeter: number;
  minLength: number;
  maxLength: number;
  defaultSpeed: number; // m/s
  defaultMaxForce: number; // Newtons
  compliance: number;
  density: number; // kg per meter
  color: string;
  accentColor: string;
}

export const HYDRAULIC_SPEC: HydraulicSpec = {
  id: 'hydraulic',
  name: 'Hydraulik',
  shortDesc: 'Einstellbarer Hubzylinder',
  hotkey: '5',
  baseCost: 350,
  costPerMeter: 280,
  minLength: 1.0,
  maxLength: 5.0,
  defaultSpeed: 1.65,
  defaultMaxForce: 88000,
  compliance: 0.00000045,
  density: 36,
  color: '#0f766e',
  accentColor: '#14b8a6',
};

