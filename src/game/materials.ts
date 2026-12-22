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

export interface HydraulicToolSpec {
  id: 'hydraulic' | 'hydraulicSupport';
  name: string;
  shortDesc: string;
  hotkey: string;
  baseCost: number;
  costPerMeter: number;
  minLength: number;
  maxLength: number;
  strokeRatio: number; // default extension delta ratio (0.35 = extends +35%)
  maxForce: number;
  color: string;
  accentColor: string;
}

export const HYDRAULIC_SPECS: Record<'hydraulic' | 'hydraulicSupport', HydraulicToolSpec> = {
  hydraulic: {
    id: 'hydraulic',
    name: 'Hydraulik',
    shortDesc: 'Hebt & bewegt',
    hotkey: '5',
    baseCost: 450,
    costPerMeter: 280,
    minLength: 1.0,
    maxLength: 7.5,
    strokeRatio: 0.45,
    maxForce: 85000,
    color: '#1e3a52',
    accentColor: '#f59e0b',
  },
  hydraulicSupport: {
    id: 'hydraulicSupport',
    name: 'Hydr. Stütze',
    shortDesc: 'Stabilisiert Lasten',
    hotkey: '6',
    baseCost: 350,
    costPerMeter: 240,
    minLength: 1.0,
    maxLength: 6.5,
    strokeRatio: 0.0,
    maxForce: 145000,
    color: '#334155',
    accentColor: '#0ea5e9',
  },
};

export const HYDRAULIC_TOOL_ORDER: Array<'hydraulic' | 'hydraulicSupport'> = [
  'hydraulic',
  'hydraulicSupport',
];

