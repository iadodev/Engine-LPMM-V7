// Cenário: importe daqui. Os módulos abaixo registram os assets em SCENERY (efeito colateral do import).

import './houses.js';
import './buildings.js';
import './trees.js';
import './roads.js';
import './vehicles.js';
import './props.js';
import './construction.js';
import './generico.js';
import './animais.js';
import './natureza.js';
import './escola_ciencia.js';
import './casa_transporte.js';
import './v3_mundo.js';
import './v3_interior.js';
import './anatomia.js';
// V4
import './v4_vegetacao.js';
import './v4_alimentos.js';
import './v4_cidade.js';
import './v4_transporte.js';
import './v4_interior.js';
import './v4_ciencia_natureza.js';
import './v4_animais.js';
// V5
import './v5_por_dentro.js';
import './v5_pd_cidade.js';
import './v5_pd_maquinas.js';
import './v5_pd_corpo.js';
import './v5_familias.js';
import './v6_plateia.js';
// V7
import './v7_explicativos.js';
import './v7_biblioteca.js'; // V7: objetos que vídeos criaram (assets/biblioteca)
import './v72_casas.js'; // V7.2: casas e prédios com vãos reais, vidro e interior (só versao 7)
import './v72_veiculos.js'; // V7.2: veículos com interior, vidro e assentos (só versao 7)
import './v72_objetos.js'; // V7.2: eletrodomésticos e móveis ocos (geladeira com comida, guarda-roupa...) que abrem com etapa (só versao 7)
import './v74.js';
import './v72_animais.js'; // V7.2: animais com esqueleto rígido (1 desenho cada), pelagens e poses (só versao 7)

export {
  SCENERY, CATEGORIES, PAL, SKIES, makeScenery, setProgress, updateScenery, rollWheels, sceneryBox, setupEnvironment,
  setEnvironmentTime, rng,
} from './kit.js';

import { SCENERY } from './kit.js';
export const SCENERY_IDS = Object.keys(SCENERY);
