// src/pages/Stat/Stat.jsx

import React, { useState, useEffect, useRef } from 'react';
import { progressTree } from '../../data/progressTree';
import { theme } from '../../styles/theme';

const asset = (path) => `${process.env.PUBLIC_URL}${path}`;

const COUNTRIES = [
  { name: 'USA', flag: asset('/assets/img/flag/country_usa.svg') },
  { name: 'Germany', flag: asset('/assets/img/flag/country_germany.svg') },
  { name: 'USSR', flag: asset('/assets/img/flag/country_ussr.svg') },
  { name: 'Great Britain', flag: asset('/assets/img/flag/country_britain.svg') },
  { name: 'Japan', flag: asset('/assets/img/flag/country_japan.svg') },
  { name: 'China', flag: asset('/assets/img/flag/country_china.svg') },
  { name: 'Italy', flag: asset('/assets/img/flag/country_italy.svg') },
  { name: 'France', flag: asset('/assets/img/flag/country_france.svg') },
  { name: 'Sweden', flag: asset('/assets/img/flag/country_sweden.svg') },
  { name: 'Israel', flag: asset('/assets/img/flag/country_israel.svg') },
];

const VEHICLE_TYPES = [
  {
    type: 'Avion',
    key: 'Avion',
    icon: asset('/assets/img/icons/avion_icon.svg'),
  },
  {
    type: 'Helico',
    key: 'Helico',
    icon: asset('/assets/img/icons/helico_icon.svg'),
  },
  {
    type: 'Tank',
    key: 'Tank',
    icon: asset('/assets/img/icons/tank_icon.svg'),
  },
  {
    type: 'Bateau',
    key: 'Bateau',
    icon: asset('/assets/img/icons/bateau_icon.svg'),
  },
  {
    type: 'Cotier',
    key: 'Cotier',
    icon: asset('/assets/img/icons/cotier_icon.svg'),
  },
];

const STORAGE_KEY = 'wt-progress-tracker-progress';

const EXCLUDED_EVENT_IDS = new Set([]);

const SL_HISTORY_STORAGE_KEY = 'wt-progress-tracker-sl-history';
const SL_BASE_STORAGE_KEY = 'wt-progress-tracker-sl-base';

// Calcule un pas d'échelle "propre" (1, 2, 2.5, 5 × 10^n) selon la hauteur en pixels
const computeNiceTicks = (minVal, maxVal, plotHeightPx) => {
  const targetTicks = Math.max(2, Math.floor(plotHeightPx / 38));
  const rawRange = Math.max(maxVal - minVal, 1);
  const roughStep = rawRange / targetTicks;
  const magnitude = Math.pow(10, Math.floor(Math.log10(roughStep)));
  const normalized = roughStep / magnitude;

  let niceNormalized;
  if (normalized <= 1) niceNormalized = 1;
  else if (normalized <= 2) niceNormalized = 2;
  else if (normalized <= 2.5) niceNormalized = 2.5;
  else if (normalized <= 5) niceNormalized = 5;
  else niceNormalized = 10;

  const step = Math.max(1, Math.round(niceNormalized * magnitude));
  const firstTick = Math.ceil(minVal / step) * step;
  const ticks = [];
  for (let v = firstTick; v <= maxVal; v += step) {
    ticks.push(v);
  }
  return { ticks, step };
};

// Raccourcit les libellés longs d'actions pour l'axe X du graphique
const getShortActionLabel = (label) => {
  const map = [
    [/^Temps\s+Jou[ée]/i, 'Temps jeu'],
    [/^Capture\s+de\s+zones?/i, 'Captures'],
    [/^Destruction\s+(?:de\s+cibles?|d['’\s]?(?:avions?|chars?|navires?|bases?))/i, 'Kills'],
    [/^Temps\s+d['’\s]?activit[ée]/i, 'Activité'],
    [/^Bonus\s+de\s+comp[ée]tence/i, 'Compétence'],
    [/^Bonus\s+de\s+recherche/i, 'Bonus rech.'],
    [/^Assistance\s+[àa]\s+la\s+destruction/i, 'Assists'],
    [/^Prix$/i, 'Prix'],
    [/^Coups?\s+critiques?/i, 'Critiques'],
    [/^D[ée]g[âa]ts?\s+importants/i, 'Dégâts imp.'],
    [/^D[ée]g[âa]ts?\s+inflig[ée]s?/i, 'Dégâts'],
    [/^Destruction\s+d['’\s]?ennemis\s+rep[ée]r[ée]s?/i, 'Repérage'],
    [/^Destructions?\s+de\s+munitions?/i, 'Munitions'],
    [/^Touch[ée]s?\s+sur\s+l['’\s]?ennemi/i, 'Touchés'],
    [/^R[ée]parations?\s+d['’\s]?alli[ée]s?/i, 'Réparations'],
    [/^Exploration/i, 'Éclaireur'],
    [/^Bombardement/i, 'Bases'],
  ];
  for (const [regex, short] of map) {
    if (regex.test(label)) return short;
  }
  return label.length > 12 ? `${label.slice(0, 11)}…` : label;
};

const parseBattleReport = (raw) => {
  const text = String(raw || '').replace(/\r/g, '');
  const rawLines = text.split('\n').filter((line) => line.trim().length > 0);
  const lines = rawLines.map((line) => line.trim());

  const sessionMatch = text.match(/\bSession(?:\s*(?:ID|#|n[°o]|num[eé]ro))?\s*[:：#]?\s*([A-Za-z0-9_-]+)/i);
  const battle = (lines.find((line) => /^(?:Victoire|Défaite|Égalité)\s+en\s+/i.test(line)) ||
    lines.find((line) => /(?:arctique|désert|urbain|forêt|base polaire)/i.test(line)) || 'Bataille')
    .replace(/\s*Temps Joué.*$/i, '').trim();

  const parseSignedNumber = (value) => {
    const cleaned = String(value || '').replace(/[\s\u00a0\u202f.,]/g, '');
    const num = Number(cleaned);
    return Number.isFinite(num) ? num : 0;
  };
  const parseNumber = (value) => Math.max(0, parseSignedNumber(value));

  // Privilégie le total net en bas du rapport ("Total: 88709 SL, ...") sinon "Gagné: 88969 SL"
  const netSlMatch = text.match(/^Total\s*[:：]\s*([+-]?[\d\s\u00a0\u202f.,]+)\s*SL/im);
  const slMatch = netSlMatch ||
    text.match(/Gagn[ée]\s*[:：]?\s*([+-]?[\d\s\u00a0\u202f.,]+)\s*SL/i) ||
    text.match(/SL gagn[ée]s?\s*[:：]?\s*([+-]?[\d\s\u00a0\u202f.,]+)/i);

  // 1. Extraction de "Temps Joué   13:24   2888 RP" (même s'il est sur la ligne du titre)
  const playTimeMatch = text.match(/Temps\s+Jou[ée][^\d\n]*(\d{1,3}:\d{2})[^\d\n]*([\d\s\u00a0\u202f.,]+)\s*RP\b/i);
  const playTime = playTimeMatch ? playTimeMatch[1] : null;
  const playTimeRp = playTimeMatch ? parseNumber(playTimeMatch[2]) : null;

  // 2. Extraction de l'unité recherchée (1 ou 2 lignes)
  let researchedVehicle = null;
  let targetSummaryRp = null;
  let targetRp = null;

  const targetSummaryLine = lines.find((line) =>
    /\bRP\b/i.test(line) && /:\s*[\d\s\u00a0\u202f.,]+\s*RP\s*:\s*[\d\s\u00a0\u202f.,]+\s*RP\s*$/i.test(line)
  );
  if (targetSummaryLine) {
    const match = targetSummaryLine.match(/^(.+?)\s*:\s*([\d\s\u00a0\u202f.,]+)\s*RP\s*:\s*([\d\s\u00a0\u202f.,]+)\s*RP\s*$/i);
    if (match) {
      researchedVehicle = match[1].trim();
      targetSummaryRp = parseNumber(match[2]);
      targetRp = parseNumber(match[3]);
    }
  }

  const researchedHeaderIdx = lines.findIndex((line) => /^(?:Unité recherchée|Véhicule recherché|Recherche en cours)\s*[:：]/i.test(line));
  if (!researchedVehicle && researchedHeaderIdx !== -1) {
    const headerLine = lines[researchedHeaderIdx];
    const inlineContent = headerLine.replace(/^(?:Unité recherchée|Véhicule recherché|Recherche en cours)\s*[:：]\s*/i, '').trim();
    const candidateLine = inlineContent || lines[researchedHeaderIdx + 1] || '';
    const candidateMatch = candidateLine.match(/^(.+?)\s*[:：]\s*([\d\s\u00a0\u202f.,]+)\s*RP\s*$/i);
    if (candidateMatch) {
      researchedVehicle = candidateMatch[1].trim();
      targetRp = parseNumber(candidateMatch[2]);
    } else if (candidateLine) {
      researchedVehicle = candidateLine.replace(/\s*[:：]\s*[\d\s\u00a0\u202f.,]+\s*RP\s*$/i, '').trim();
    }
  }

  if (researchedVehicle && targetRp === null) {
    const targetLine = lines.find((line) => line.startsWith(researchedVehicle) && /\bRP\b/i.test(line));
    const match = targetLine && targetLine.match(/([\d\s\u00a0\u202f.,]+)\s*RP/i);
    if (match) targetRp = parseNumber(match[1]);
  }

  // 3. Extraction des véhicules ("Progrès de recherche")
  const vehicleLines = [];
  const vehicleLineRegex = /^(.+?)\s*[:：]\s*([\d\s\u00a0\u202f.,]+)\s*RP\s*$/i;
  lines.forEach((line) => {
    if (
      /^Temps\s+Jou[ée]/i.test(line) ||
      /^Tous les véhicules\s*:/i.test(line) ||
      line === targetSummaryLine ||
      /\d+%\s+\d{1,3}:\d{2}/.test(line)
    ) return;
    const match = line.match(vehicleLineRegex);
    if (!match) return;
    const name = match[1].trim();
    if (/^(?:total|rp total|gagné|unité recherchée|véhicule recherché|recherche en cours)$/i.test(name)) return;
    if (researchedVehicle && name.toLowerCase() === researchedVehicle.toLowerCase()) return;
    vehicleLines.push({ name, rp: parseNumber(match[2]) });
  });

  // Repli si le rapport n'affiche pas le détail RP par véhicule en bas (ex: batailles aériennes)
  if (vehicleLines.length === 0) {
    const damagedMatch = text.match(/V[ée]hicules?\s+endommag[ée]s?\s*[:：]\s*([^\n]+)/i);
    const fallbackVehicle = damagedMatch
      ? damagedMatch[1].split(',')[0].trim()
      : (() => {
          const detailLine = lines.find((l) => /^\d{1,3}:\d{2}\s+.+?\s+\d+\s+points de score/i.test(l));
          if (!detailLine) return null;
          const m = detailLine.match(/^\d{1,3}:\d{2}\s+(.+?)\s{2,}/);
          return m ? m[1].trim() : null;
        })();

    const crpMatch = text.match(/Gagn[ée]\s*[:：]?\s*[\d\s\u00a0\u202f.,]+\s*SL\s*,\s*([\d\s\u00a0\u202f.,]+)\s*CRP/i);
    const fallbackRp = crpMatch ? parseNumber(crpMatch[1]) : targetRp;

    if (fallbackVehicle && fallbackRp > 0) {
      vehicleLines.push({ name: fallbackVehicle, rp: fallbackRp });
    }
  }

  // 4. Extraction des catégories d'actions
  const actionLines = [];
  if (playTimeRp !== null && playTimeRp > 0) {
    actionLines.push({ name: 'Temps joué', rp: playTimeRp });
  }

  // Extraction explicite de "Temps d'activité" même s'il n'est pas en début de ligne
  const activityMatch = text.match(/Temps\s+d['’\s]?activit[ée][^\n]*?\b([\d\s\u00a0\u202f.,]+)\s*RP\b/i);
  if (activityMatch) {
    const activityRp = parseNumber(activityMatch[1]);
    if (activityRp > 0) {
      actionLines.push({ name: "Temps d'activité", rp: activityRp });
    }
  }

  const VALID_ACTION_REGEX = /^(?:Capture\s+de\s+zones?|Destruction\s+(?:de\s+cibles?|d['’\s]?(?:avions?|chars?|navires?|bases?))|Bonus\s+de\s+comp[ée]tence|Bonus\s+de\s+recherche\s+de\s+v[ée]hicule|Assistance\s+[àa]\s+la\s+destruction|Prix|R[ée]compenses?\s+et\s+prix|Coups?\s+critiques?(?:\s+inflig[ée]s?)?|D[ée]g[âa]ts?(?:\s+importants)?\s+inflig[ée]s?|Destruction\s+d['’\s]?ennemis\s+rep[ée]r[ée]s?|Destructions?\s+de\s+munitions?|Touch[ée]s?\s+sur\s+l['’\s]?ennemi|R[ée]parations?\s+d['’\s]?alli[ée]s?|Exploration|Rep[ée]rage\s+des\s+adversaires|Bombardement\s+de\s+bases?)\b/i;

  lines.forEach((line) => {
    if (!VALID_ACTION_REGEX.test(line)) return;

    const actionMatch = line.match(/^(.+?)\s+([\d\s\u00a0\u202f.,]+)\s*RP\b/i);
    if (!actionMatch) return;

    const rp = parseNumber(actionMatch[2]);
    if (rp <= 0) return;

    const cleanName = actionMatch[1]
      .replace(/\s+\d{1,3}:\d{2}\s*$/, '')
      .replace(/\s+[\d\s\u00a0\u202f.,]+\s*SL\s*$/i, '')
      .replace(/\s+\d+\s*$/, '')
      .trim();

    if (cleanName) {
      actionLines.push({ name: cleanName, rp });
    }
  });

  const explicitAllRp = text.match(/Tous les véhicules\s*[:：]?\s*([\d\s\u00a0\u202f.,]+)\s*RP/i) ||
    text.match(/(?:RP de tous les véhicules|RP total véhicules|Total RP véhicules)\s*[:：]?\s*([\d\s\u00a0\u202f.,]+)\s*RP/i);
  const allVehicleRp = explicitAllRp
    ? parseNumber(explicitAllRp[1])
    : vehicleLines.reduce((sum, vehicle) => sum + vehicle.rp, 0);

  const sl = slMatch ? parseSignedNumber(slMatch[1]) : null;
  if (sl === null || !researchedVehicle || targetRp === null) return null;

  const fingerprintSource = text.replace(/\s+/g, ' ').trim();
  let fingerprint = 2166136261;
  for (let i = 0; i < fingerprintSource.length; i += 1) {
    fingerprint ^= fingerprintSource.charCodeAt(i);
    fingerprint = Math.imul(fingerprint, 16777619);
  }
  const session = sessionMatch ? sessionMatch[1] : `auto-${(fingerprint >>> 0).toString(16)}`;
  return {
    session,
    battle,
    sl,
    playTime,
    playTimeRp,
    researchedVehicle,
    targetSummaryRp,
    targetRp,
    vehicleLines,
    actionLines,
    allVehicleRp,
  };
};


/*
- Exclusions manuelles pour la heatmap
- Format: { countryName: { typeKey: [rankNames] } }
- Utile pour les cas où des données existent mais doivent être ignorées
 */
const EXCLUDED_RANKS = {
  // Exemple: Israel: { Avion: ['I', 'II', 'III'] },
};

// Véhicules à considérer comme "communs" même s'ils sont
// normalement premium, squadron ou event.
const FORCED_COMMON_VEHICLES = [
  // Exemples :
  // "vehicle_id_1",
  // "vehicle_id_2",
];

const FORCED_EVENT_VEHICLES = [
  "meteor_frmk9_iaf",
];

const RpIcon = ({ size = '1em' }) => (
  <img
    src={asset('/assets/img/icons/rp_icon.svg')}
    alt="RP"
    style={{
      height: size,
      width: size,
      verticalAlign: 'middle',
      marginLeft: '4px',
    }}
  />
);

const SlIcon = ({ size = '1em' }) => (
  <img
    src={asset('/assets/img/icons/sl_icon.svg')}
    alt="SL"
    style={{
      height: size,
      width: size,
      verticalAlign: 'middle',
      marginLeft: '4px',
    }}
  />
);

const GeIcon = ({ size = '1em' }) => (
  <img
    src={asset('/assets/img/icons/ge_icon.svg')}
    alt="GE"
    style={{
      height: size,
      width: size,
      verticalAlign: 'middle',
      marginLeft: '4px',
    }}
  />
);

const getFilterButtonStyle = (active) => ({
  padding: '7px 12px',
  border: active
    ? `1px solid ${theme.colors.accent}`
    : `1px solid ${theme.colors.border}`,
  borderRadius: theme.radius.sm,
  backgroundColor: active ? theme.colors.accent : 'transparent',
  color: active ? theme.colors.background : theme.colors.textMuted,
  cursor: 'pointer',
  fontWeight: active ? '600' : '400',
  display: 'inline-flex',
  alignItems: 'center',
  transition: 'all 0.15s ease',
  '&:hover': {
    backgroundColor: active ? theme.colors.accentHover : theme.colors.surfaceLight,
  },
});

const getHeatmapStyle = (percentage) => {
  if (percentage === null) {
    return {
      backgroundColor: '#2a3340',
      color: '#5a6a7a',
    };
  }

  if (percentage >= 100) {
    return {
      backgroundColor: theme.colors.success,
      color: '#fff',
    };
  }

  if (percentage >= 75) {
    return {
      backgroundColor: '#4caf50',
      color: '#fff',
    };
  }

  if (percentage >= 50) {
    return {
      backgroundColor: theme.colors.warning,
      color: '#1a1a1a',
    };
  }

  if (percentage >= 25) {
    return {
      backgroundColor: '#e65100',
      color: '#fff',
    };
  }

  return {
    backgroundColor: theme.colors.danger,
    color: '#fff',
  };
};

const areAllModsCompleted = (vehicleData, progressEntry) => {
  const categories = vehicleData?.modifications?.categories;

  if (!categories) return false;

  const researchedSet = new Set(progressEntry?.researchedMods || []);

  for (const cat of Object.values(categories)) {
    for (const mod of Object.values(cat.mods || {})) {
      const rpCost = Number(mod.rp_cost) || 0;

      if (!(rpCost === 0 || researchedSet.has(mod.id))) {
        return false;
      }
    }
  }

  return true;
};

/*
- Retourne tous les véhicules réels d'un rang.
 *
- Certains éléments de progressTree sont des groupes possédant
- des children. On conserve ici le même comportement que le code
- original : le groupe lui-même n'est pas compté, seuls ses enfants
- sont considérés comme véhicules.
 */
const getRankVehicles = (rank) => {
  const vehicles = [];

  Object.values(rank?.vehicles || {}).forEach((vehicle) => {
    if (vehicle.children && vehicle.children.length > 0) {
      vehicle.children.forEach((child) => {
        if (child?.id) {
          vehicles.push(child);
        }
      });
    } else if (vehicle?.id) {
      vehicles.push(vehicle);
    }
  });

  return vehicles;
};

/*
- Détermine si un véhicule est "commun" ou "non commun"
- 
- Commun : premium === false, squadron === false, event === false
- Non commun : premium === true, squadron === true, event === true
- 
- Les véhicules dans FORCED_COMMON_VEHICLES sont toujours considérés comme communs
 */
const getVehicleCategory = (vehicle) => {
  // Forcer en commun
  if (FORCED_COMMON_VEHICLES.includes(vehicle.id)) {
    return 'common';
  }

  // Forcer en Event (non commun)
  if (FORCED_EVENT_VEHICLES.includes(vehicle.id)) {
    return 'non-common';
  }

  const isSpecial = vehicle.premium || vehicle.squadron || vehicle.event;

  return isSpecial ? 'non-common' : 'common';
};

const Stat = () => {
  const [progressData, setProgressData] = useState(null);
  const [slHistory, setSlHistory] = useState(() => {
    try {
      const saved = localStorage.getItem(SL_HISTORY_STORAGE_KEY);
      const parsed = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (error) {
      console.warn('Erreur de lecture de l’historique SL', error);
      return [];
    }
  });

  const [baseSl, setBaseSl] = useState(() => {
    try {
      const saved = localStorage.getItem(SL_BASE_STORAGE_KEY);
      const parsed = Number(saved);
      return saved !== null && Number.isFinite(parsed) ? parsed : 0;
    } catch (error) {
      return 0;
    }
  });

  const [battleReportText, setBattleReportText] = useState('');
  const [reportMessage, setReportMessage] = useState('');
  const [hoveredBattle, setHoveredBattle] = useState(null);
  const [pinnedBattleSession, setPinnedBattleSession] = useState(null);
  const [hoveredExpense, setHoveredExpense] = useState(null);
  const [pinnedExpenseKey, setPinnedExpenseKey] = useState(null);
  const [chartTab, setChartTab] = useState('Par char');
  const [hoveredBarIndex, setHoveredBarIndex] = useState(null);
  const [mainChartSize, setMainChartSize] = useState({ height: 220, minWidth: 0 });
  const [chartSize, setChartSize] = useState({ height: 185, minWidth: 0 });
  const battleTooltipRef = useRef(null);
  const tooltipCloseTimeoutRef = useRef(null);

  const openBattleTooltip = (entry, clientX, clientY, capitalAfter = null) => {
    if (tooltipCloseTimeoutRef.current) {
      clearTimeout(tooltipCloseTimeoutRef.current);
      tooltipCloseTimeoutRef.current = null;
    }
    setHoveredBattle({ entry, clientX, clientY, capitalAfter });
  };

  const scheduleCloseBattleTooltip = () => {
    if (tooltipCloseTimeoutRef.current) {
      clearTimeout(tooltipCloseTimeoutRef.current);
    }
    tooltipCloseTimeoutRef.current = setTimeout(() => {
      setHoveredBattle(null);
      tooltipCloseTimeoutRef.current = null;
    }, 120);
  };

  const openExpenseTooltip = (point, clientX, clientY) => {
    if (tooltipCloseTimeoutRef.current) {
      clearTimeout(tooltipCloseTimeoutRef.current);
      tooltipCloseTimeoutRef.current = null;
    }

    setHoveredExpense({ point, clientX, clientY });
  };

  const scheduleCloseExpenseTooltip = () => {
    if (tooltipCloseTimeoutRef.current) {
      clearTimeout(tooltipCloseTimeoutRef.current);
    }

    tooltipCloseTimeoutRef.current = setTimeout(() => {
      setHoveredExpense(null);
      tooltipCloseTimeoutRef.current = null;
    }, 120);
  };

  useEffect(() => {
    const handleOutsidePointerDown = (event) => {
      if (
        event.target.closest?.(
          '[data-battle-tooltip], [data-battle-point], [data-battle-chart], [data-expense-tooltip], [data-expense-point]'
        )
      ) return;

      setPinnedBattleSession(null);
      setPinnedExpenseKey(null);
    };
    document.addEventListener('pointerdown', handleOutsidePointerDown);
    return () => {
      document.removeEventListener('pointerdown', handleOutsidePointerDown);
      if (tooltipCloseTimeoutRef.current) {
        clearTimeout(tooltipCloseTimeoutRef.current);
      }
    };
  }, []);

  const [expandedCountry, setExpandedCountry] = useState(null);
  const [expandedType, setExpandedType] = useState(null);
  const [expandedRank, setExpandedRank] = useState(null);
  
  // Filtres unifiés
  const [filterCountry, setFilterCountry] = useState('all');
  const [filterType, setFilterType] = useState('all');
  const [filterRank, setFilterRank] = useState('all');
  const [filterCategory, setFilterCategory] = useState('all');

  // Réinitialisation des filtres
  const resetFilters = () => {
    setFilterCountry('all');
    setFilterType('all');
    setFilterRank('all');
    setFilterCategory('all');
  };

  useEffect(() => {
    localStorage.setItem(
      SL_HISTORY_STORAGE_KEY,
      JSON.stringify(slHistory)
    );
  }, [slHistory]);

  useEffect(() => {
    localStorage.setItem(
      SL_BASE_STORAGE_KEY,
      String(baseSl)
    );
  }, [baseSl]);

  const startMainChartResize = (event, currentHeight, currentWidth) => {
    event.preventDefault();
    const startX = event.clientX;
    const startY = event.clientY;

    const onPointerMove = (moveEvent) => {
      const nextHeight = Math.max(150, Math.min(700, currentHeight + (moveEvent.clientY - startY)));
      const nextWidth = Math.max(320, Math.min(2400, currentWidth + (moveEvent.clientX - startX)));
      setMainChartSize({ height: nextHeight, minWidth: nextWidth });
    };

    const onPointerUp = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
  };

  const startChartResize = (event, currentHeight, currentWidth) => {
    event.preventDefault();
    const startX = event.clientX;
    const startY = event.clientY;

    const onPointerMove = (moveEvent) => {
      const nextHeight = Math.max(140, Math.min(700, currentHeight + (moveEvent.clientY - startY)));
      const nextWidth = Math.max(360, Math.min(2400, currentWidth + (moveEvent.clientX - startX)));
      setChartSize({ height: nextHeight, minWidth: nextWidth });
    };

    const onPointerUp = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
  };

  const handleBattleReportPaste = (event) => {
    const pastedText = event.clipboardData?.getData('text') || '';
    if (!pastedText.trim()) return;
    event.preventDefault();
    const parsed = parseBattleReport(pastedText);
    // Le rapport est traité directement depuis le presse-papiers : ne pas le conserver dans la zone.
    setBattleReportText('');
    if (!parsed) {
      setReportMessage('Rapport non reconnu : vérifie l’identifiant Session, les SL gagnés et les RP du véhicule recherché.');
      return;
    }
    parsed.recordedAt = new Date().toISOString();
    setReportMessage('');
    setSlHistory((current) => {
      const existingIndex = current.findIndex(
        (entry) => String(entry.session) === String(parsed.session)
      );

      if (existingIndex !== -1) {
        const updated = [...current];

        updated[existingIndex] = {
          ...parsed,
          recordedAt:
            current[existingIndex].recordedAt || parsed.recordedAt,
        };

        return updated;
      }

      return [...current, parsed];
    });
  };

  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_KEY);

    if (saved) {
      try {
        setProgressData(JSON.parse(saved));
      } catch (e) {
        console.warn('Erreur de parsing localStorage', e);
        setProgressData({});
      }
    } else {
      setProgressData({});
    }
  }, []);

  useEffect(() => {
    const refreshProgress = () => {
      try {
        const saved = localStorage.getItem(STORAGE_KEY);
        setProgressData(saved ? JSON.parse(saved) : {});
      } catch (error) {
        console.warn('Erreur de mise à jour des dépenses SL', error);
      }
    };

    window.addEventListener('wt-progress-updated', refreshProgress);

    return () => {
      window.removeEventListener('wt-progress-updated', refreshProgress);
    };
  }, []);

  const getAutomaticSlExpenses = () => {
    if (!progressData) return [];

    return Object.entries(progressData).flatMap(
      ([vehicleId, progress]) => {
        return (progress.slPurchases || []).map((purchase) => ({
          ...purchase,
          vehicleId,
          source: 'tech-tree',
        }));
      }
    );
  };

  const getAvailableTypes = (countryName) => {
    return VEHICLE_TYPES.filter(
      (vt) => progressTree[`${countryName}_${vt.key}`]
    );
  };

  /*
- Fonction utilitaire pour vérifier si un véhicule doit être inclus
- selon les filtres actuels (pays, type, rang, catégorie)
   */
  const shouldIncludeVehicle = (vehicle, countryName, vehicleType, rankName) => {
    if (!vehicle?.id) return false;

    // Filtre catégorie (commun / non commun)
    if (filterCategory !== 'all') {
      const category = getVehicleCategory(vehicle);
      if (category !== filterCategory) {
        return false;
      }
    }

    return true;
  };

  /*
- Calcule les statistiques d'un ensemble de véhicules.
- Cette fonction sert à la fois pour les statistiques globales
- et pour les cartes de pays.
   */
  const calculateVehicleStats = (vehicles) => {
    const stats = {
      total: 0,
      owned: 0,
      specialTotal: 0,
      specialOwned: 0,
      talismans: 0,
      baseCrew: 0,
      expertCrew: 0,
      aceCrew: 0,
      modsComplete: 0,
      totalGeSpent: 0,
    };

    vehicles.forEach((vehicle) => {
      if (!vehicle?.id) return;

      // Appliquer le filtre catégorie
      if (filterCategory !== 'all') {
        const category = getVehicleCategory(vehicle);
        if (category !== filterCategory) {
          return;
        }
      }

      const prog = progressData?.[vehicle.id] || {};
      const purchased = prog.purchased === true;
      if (purchased && areAllModsCompleted(vehicle, prog)) {
        stats.modsComplete++;
      }

      const isSpecial =
        !EXCLUDED_EVENT_IDS.has(vehicle.id) &&
        (vehicle.premium || vehicle.squadron || vehicle.event);

      stats.total++;

      if (purchased) {
        stats.owned++;
      }

      if (isSpecial) {
        stats.specialTotal++;

        if (purchased) {
          stats.specialOwned++;
        }
      }

      if (purchased) {
        const talismanCostGe = Number(vehicle.talisman_cost_ge) || 0;

        const hasTalisman =
          talismanCostGe === 0 || prog.talisman_purchased === true;

        if (hasTalisman) {
          stats.talismans++;
        }

        if (
          hasTalisman &&
          talismanCostGe > 0 &&
          prog.talisman_purchased === true
        ) {
          stats.totalGeSpent += talismanCostGe;
        }

        const crewLevel = Number(prog.crewPurchased) || 0;

        // Compteurs cumulatifs : un équipage AS est aussi Expert et Base
        if (crewLevel >= 1) stats.baseCrew++;
        if (crewLevel >= 2) stats.expertCrew++;
        if (crewLevel >= 3) stats.aceCrew++;

        if (areAllModsCompleted(vehicle, prog)) {
          stats.modsComplete++;
        }
      }
    });

    return stats;
  };

  /*
- Calcule les statistiques globales avec les filtres appliqués
   */
  const getGlobalStats = () => {
    const vehicles = [];

    COUNTRIES.forEach((country) => {
      // Filtre pays
      if (filterCountry !== 'all' && country.name !== filterCountry) {
        return;
      }

      getAvailableTypes(country.name).forEach((vt) => {
        // Filtre type
        if (filterType !== 'all' && vt.key !== filterType) {
          return;
        }

        const tree = progressTree[`${country.name}_${vt.key}`];

        Object.values(tree?.ranks || {}).forEach((rank) => {
          // Filtre rang
          if (filterRank !== 'all' && String(rank.name) !== String(filterRank)) {
            return;
          }

          const rankVehicles = getRankVehicles(rank);
          rankVehicles.forEach((vehicle) => {
            if (shouldIncludeVehicle(vehicle, country.name, vt.key, rank.name)) {
              vehicles.push(vehicle);
            }
          });
        });
      });
    });

    return calculateVehicleStats(vehicles);
  };


  /*
- Calcule les totaux SL/RP pour un pays et un type avec les filtres
   */
  const getTotalsForCountryAndType = (countryName, type) => {
    const treeKey = `${countryName}_${type}`;
    const tree = progressTree[treeKey];

    if (!tree || !progressData) {
      return { sl: 0, rp: 0 };
    }

    let totalSL = 0;
    let totalRP = 0;

    const processVehicle = (vehicle) => {
      if (!vehicle?.id) return;

      // Appliquer le filtre catégorie
      if (filterCategory !== 'all') {
        const category = getVehicleCategory(vehicle);
        if (category !== filterCategory) {
          return;
        }
      }

      const prog = progressData[vehicle.id] || {};
      const purchased = prog.purchased || false;

      if (purchased) {
        totalSL += Number(vehicle.sl_cost) || 0;
      }

      totalRP += Number(prog.rp_researched) || 0;

      const mods = vehicle.modifications?.categories || {};

      Object.values(mods).forEach((cat) => {
        Object.values(cat.mods || {}).forEach((mod) => {
          const modId = mod.id;
          const isResearched = (prog.researchedMods || []).includes(modId);

          if (isResearched) {
            totalSL += Number(mod.sl_cost) || 0;
            totalRP += Number(mod.rp_cost) || 0;
          } else {
            const modRpValue = prog.modRpValues?.[modId] || 0;
            totalRP += Number(modRpValue) || 0;
          }
        });
      });

      const crewLevel = Number(prog.crewPurchased) || 0;

      if (crewLevel >= 1) {
        totalSL += Number(vehicle.crew_training_sl) || 0;
      }

      if (crewLevel >= 2) {
        totalSL += Number(vehicle.experts_sl) || 0;
      }

      if (vehicle.children) {
        vehicle.children.forEach((child) => processVehicle(child));
      }
    };

    Object.values(tree.ranks || {}).forEach((rank) => {
      // Filtre rang
      if (filterRank !== 'all' && String(rank.name) !== String(filterRank)) {
        return;
      }

      Object.values(rank.vehicles || {}).forEach((vehicle) => {
        if (vehicle.children && vehicle.children.length > 0) {
          vehicle.children.forEach((child) => processVehicle(child));
        } else {
          processVehicle(vehicle);
        }
      });
    });

    return {
      sl: totalSL,
      rp: totalRP,
    };
  };

  /*
- Calcule les totaux SL/RP pour un rang avec les filtres
   */
  const getTotalsForRank = (countryName, type, rank) => {
    const treeKey = `${countryName}_${type}`;
    const tree = progressTree[treeKey];

    if (!tree || !progressData || !rank) {
      return { sl: 0, rp: 0 };
    }

    let totalSL = 0;
    let totalRP = 0;

    const processVehicle = (vehicle) => {
      if (!vehicle?.id) return;

      // Appliquer le filtre catégorie
      if (filterCategory !== 'all') {
        const category = getVehicleCategory(vehicle);
        if (category !== filterCategory) {
          return;
        }
      }

      const prog = progressData[vehicle.id] || {};
      const purchased = prog.purchased || false;

      if (purchased) {
        totalSL += Number(vehicle.sl_cost) || 0;
      }

      totalRP += Number(prog.rp_researched) || 0;

      const mods = vehicle.modifications?.categories || {};

      Object.values(mods).forEach((cat) => {
        Object.values(cat.mods || {}).forEach((mod) => {
          const modId = mod.id;
          const isResearched = (prog.researchedMods || []).includes(modId);

          if (isResearched) {
            totalSL += Number(mod.sl_cost) || 0;
            totalRP += Number(mod.rp_cost) || 0;
          } else {
            const modRpValue = prog.modRpValues?.[modId] || 0;
            totalRP += Number(modRpValue) || 0;
          }
        });
      });

      const crewLevel = Number(prog.crewPurchased) || 0;

      if (crewLevel >= 1) {
        totalSL += Number(vehicle.crew_training_sl) || 0;
      }

      if (crewLevel >= 2) {
        totalSL += Number(vehicle.experts_sl) || 0;
      }

      if (vehicle.children) {
        vehicle.children.forEach((child) => processVehicle(child));
      }
    };

    Object.values(rank.vehicles || {}).forEach((vehicle) => {
      if (vehicle.children && vehicle.children.length > 0) {
        vehicle.children.forEach((child) => processVehicle(child));
      } else {
        processVehicle(vehicle);
      }
    });

    return {
      sl: totalSL,
      rp: totalRP,
    };
  };

  /*
- Statistiques détaillées d'un rang avec les filtres
   */
  const getRankStats = (countryName, typeKey, rank) => {
    const treeKey = `${countryName}_${typeKey}`;
    const tree = progressTree[treeKey];

    if (!tree || !progressData || !rank) {
      return null;
    }

    const stats = {
      total: 0,
      commonTotal: 0,
      commonOwned: 0,
      specialTotal: 0,
      specialOwned: 0,
      talismanCount: 0,
      totalGeSpent: 0,
      baseCrew: 0,
      expertCrew: 0,
      aceCrew: 0,
      modsComplete: 0,
    };

    const processVehicle = (v) => {
      if (!v?.id) return;

      // Appliquer le filtre catégorie
      if (filterCategory !== 'all') {
        const category = getVehicleCategory(v);
        if (category !== filterCategory) {
          return;
        }
      }

      const prog = progressData[v.id] || {};
      const purchased = prog.purchased || false;

      const isSpecial =
        !EXCLUDED_EVENT_IDS.has(v.id) &&
        (v.premium || v.squadron || v.event);

      const owned = purchased;

      stats.total++;

      if (isSpecial) {
        stats.specialTotal++;

        if (owned) {
          stats.specialOwned++;
        }
      } else {
        stats.commonTotal++;

        if (owned) {
          stats.commonOwned++;
        }
      }

      if (owned) {
        const talismanCostGe = Number(v.talisman_cost_ge) || 0;

        const hasTalisman =
          talismanCostGe === 0 || prog.talisman_purchased === true;

        if (hasTalisman) {
          stats.talismanCount++;
        }

        if (
          hasTalisman &&
          talismanCostGe > 0 &&
          prog.talisman_purchased === true
        ) {
          stats.totalGeSpent += talismanCostGe;
        }

        const crewLevel = Number(prog.crewPurchased) || 0;

        if (crewLevel >= 1) stats.baseCrew++;
        if (crewLevel >= 2) stats.expertCrew++;
        if (crewLevel >= 3) stats.aceCrew++;

        if (purchased && areAllModsCompleted(v, prog)) {
          stats.modsComplete++;
        }
      }
    };

    Object.values(rank.vehicles || {}).forEach((vehicle) => {
      if (vehicle.children && vehicle.children.length > 0) {
        vehicle.children.forEach((child) => processVehicle(child));
      } else {
        processVehicle(vehicle);
      }
    });

    return stats;
  };

  const getCountryTotals = (countryName) => {
    let totalSL = 0;
    let totalRP = 0;

    getAvailableTypes(countryName).forEach((vt) => {
      // Filtre type
      if (filterType !== 'all' && vt.key !== filterType) {
        return;
      }

      const { sl, rp } = getTotalsForCountryAndType(
        countryName,
        vt.key
      );

      totalSL += sl;
      totalRP += rp;
    });

    return {
      sl: totalSL,
      rp: totalRP,
    };
  };

  /*
- Statistiques simplifiées pour la carte pays
- avec tous les filtres appliqués
   */
  const getNationCardStats = (countryName) => {
    const stats = {
      totalVehicles: 0,
      ownedVehicles: 0,
      modsComplete: 0,
      expertCrew: 0,
      sl: 0,
      rp: 0,
    };

    // Appliquer le filtre type
    let availableTypes = getAvailableTypes(countryName);
    
    if (filterType !== 'all') {
      availableTypes = availableTypes.filter(vt => vt.key === filterType);
    }

    availableTypes.forEach((vt) => {
      const treeKey = `${countryName}_${vt.key}`;
      const tree = progressTree[treeKey];

      if (!tree) return;

      // Appliquer le filtre rang
      let ranks = Object.values(tree.ranks || {});
      
      if (filterRank !== 'all') {
        ranks = ranks.filter(rank => String(rank.name) === String(filterRank));
      }

      ranks.forEach((rank) => {
        Object.values(rank.vehicles || {}).forEach((vehicle) => {
          const processVehicle = (v) => {
            if (!v?.id) return;

            // Filtrer par catégorie (commun / non commun)
            if (filterCategory !== 'all') {
              const category = getVehicleCategory(v);
              if (category !== filterCategory) {
                return;
              }
            }

            const prog = progressData[v.id] || {};
            const purchased = prog.purchased === true;

            stats.totalVehicles++;

            if (purchased) {
              stats.ownedVehicles++;
            }

            // Modifications complètes
            if (purchased && areAllModsCompleted(v, prog)) {
              stats.modsComplete++;
            }

            // Équipage expert (cumulatif)
            const crewLevel = Number(prog.crewPurchased) || 0;
            if (crewLevel >= 2) {
              stats.expertCrew++;
            }

            // SL/RP - uniquement pour les véhicules correspondant au filtre
            if (purchased) {
              stats.sl += Number(v.sl_cost) || 0;
            }

            stats.rp += Number(prog.rp_researched) || 0;

            // Mods SL/RP
            const mods = v.modifications?.categories || {};
            Object.values(mods).forEach((cat) => {
              Object.values(cat.mods || {}).forEach((mod) => {
                const modId = mod.id;
                const isResearched = (prog.researchedMods || []).includes(modId);

                if (isResearched) {
                  stats.sl += Number(mod.sl_cost) || 0;
                  stats.rp += Number(mod.rp_cost) || 0;
                } else {
                  const modRpValue = prog.modRpValues?.[modId] || 0;
                  stats.rp += Number(modRpValue) || 0;
                }
              });
            });

            // Crew training SL
            if (crewLevel >= 1) {
              stats.sl += Number(v.crew_training_sl) || 0;
            }

            // Expert SL
            if (crewLevel >= 2) {
              stats.sl += Number(v.experts_sl) || 0;
            }
          };

          if (vehicle.children?.length > 0) {
            vehicle.children.forEach(processVehicle);
          } else {
            processVehicle(vehicle);
          }
        });
      });
    });

    const completion =
      stats.totalVehicles > 0
        ? Math.round((stats.ownedVehicles / stats.totalVehicles) * 100)
        : 0;

    return {
      ...stats,
      completion,
    };
  };

  const getGlobalTotals = () => {
    let globalSL = 0;
    let globalRP = 0;

    // Appliquer les filtres aux pays affichés
    let countriesToShow = COUNTRIES;
    if (filterCountry !== 'all') {
      countriesToShow = COUNTRIES.filter(c => c.name === filterCountry);
    }

    countriesToShow.forEach((country) => {
      const totals = getCountryTotals(country.name);

      globalSL += totals.sl;
      globalRP += totals.rp;
    });

    return {
      sl: globalSL,
      rp: globalRP,
    };
  };

  /*
- PARTIE 9 - Heatmap
- Calcule le pourcentage de véhicules possédés pour un pays et un rang donnés,
- en tenant compte de tous les filtres.
- Retourne null si aucun véhicule n'existe à ce rang.
   */
  const getRankCompletion = (countryName, rankName) => {
    let total = 0;
    let owned = 0;

    // Appliquer le filtre type de véhicule
    let availableTypes = getAvailableTypes(countryName);

    if (filterType !== 'all') {
      availableTypes = availableTypes.filter(
        (vt) => vt.key === filterType
      );
    }

    availableTypes.forEach((vt) => {
      const treeKey = `${countryName}_${vt.key}`;
      const tree = progressTree[treeKey];

      if (!tree) return;

      // Vérifier les exclusions manuelles
      const excludedRanksForCountry =
        EXCLUDED_RANKS[countryName] || {};

      const excludedRanksForType =
        excludedRanksForCountry[vt.key] || [];

      if (excludedRanksForType.includes(rankName)) {
        return;
      }

      const rank = Object.values(tree.ranks || {}).find(
        (r) => String(r.name) === String(rankName)
      );

      if (!rank) return;

      Object.values(rank.vehicles || {}).forEach((vehicle) => {
        const processVehicle = (v) => {
          if (!v?.id) return;

          // Appliquer le filtre catégorie
          if (filterCategory !== 'all') {
            const category = getVehicleCategory(v);
            if (category !== filterCategory) {
              return;
            }
          }

          total++;

          const progress = progressData[v.id] || {};

          if (progress.purchased === true) {
            owned++;
          }
        };

        // Véhicule parent avec enfants
        if (vehicle.children?.length > 0) {
          vehicle.children.forEach(processVehicle);
        } else {
          processVehicle(vehicle);
        }
      });
    });

    // Aucun véhicule correspondant à ce filtre
    if (total === 0) {
      return null;
    }

    return Math.round((owned / total) * 100);
  };

  if (!progressData) {
    return (
      <div
        style={{
          padding: '20px',
          backgroundColor: theme.colors.background,
          color: theme.colors.text,
          minHeight: '100vh',
        }}
      >
        Chargement des statistiques...
      </div>
    );
  }

  const globalStats = getGlobalStats();
  const globalTotals = getGlobalTotals();

  const automaticExpenses = getAutomaticSlExpenses();
  const totalAutomaticExpenses = automaticExpenses.reduce(
    (total, expense) => total + expense.amount,
    0
  );

  const globalProgress =
    globalStats.total > 0
      ? Math.round((globalStats.owned / globalStats.total) * 100)
      : 0;

  /*
- Styles communs au nouveau dashboard.
   */
  const cardStyle = {
    backgroundColor: theme.colors.surface,
    border: `1px solid ${theme.colors.border}`,
    borderRadius: theme.radius.md,
    boxShadow: theme.shadow.panel,
  };

  const progressTrackStyle = {
    width: '100%',
    height: '10px',
    backgroundColor: '#2a3340',
    borderRadius: '999px',
    overflow: 'hidden',
  };

  const getProgressColor = (percent) => {
    if (percent >= 90) return theme.colors.success;
    if (percent >= 70) return '#66bb6a';
    if (percent >= 40) return theme.colors.warning;
    return theme.colors.accent;
  };

  // Nombre de filtres actifs
  const activeFiltersCount = [
    filterCountry !== 'all',
    filterType !== 'all',
    filterRank !== 'all',
    filterCategory !== 'all'
  ].filter(Boolean).length;

  return (
    <div
      style={{
        padding: '20px',
        maxWidth: '1400px',
        margin: '0 auto',
        backgroundColor: theme.colors.background,
        color: theme.colors.text,
        minHeight: '100vh',
      }}
    >
      {/* ========================================================= */}
      {/* DASHBOARD GLOBAL                                          */}
      {/* ========================================================= */}

      <div
        style={{
          ...cardStyle,
          padding: '24px',
          marginBottom: '20px',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: '20px',
            flexWrap: 'wrap',
          }}
        >
          <div>
            <div
              style={{
                color: theme.colors.textMuted,
                fontSize: '0.85rem',
                fontWeight: 'bold',
                textTransform: 'uppercase',
                letterSpacing: '0.06em',
                marginBottom: '6px',
              }}
            >
              Progression globale
              {activeFiltersCount > 0 && (
                <span style={{ marginLeft: '8px', fontSize: '0.7rem', color: theme.colors.accent }}>
                  ({activeFiltersCount} filtre{activeFiltersCount > 1 ? 's' : ''} actif{activeFiltersCount > 1 ? 's' : ''})
                </span>
              )}
            </div>

            <div
              style={{
                fontSize: '2rem',
                fontWeight: 'bold',
                color: theme.colors.text,
              }}
            >
              {globalStats.owned.toLocaleString()} /{' '}
              {globalStats.total.toLocaleString()}
            </div>

            <div
              style={{
                color: theme.colors.textMuted,
                marginTop: '4px',
              }}
            >
              véhicules débloqués
            </div>
          </div>

          <div
            style={{
              fontSize: '2.2rem',
              fontWeight: 'bold',
              color: getProgressColor(globalProgress),
            }}
          >
            {globalProgress}%
          </div>
        </div>

        {/* Barre globale */}
        <div style={{ marginTop: '20px' }}>
          <div style={progressTrackStyle}>
            <div
              style={{
                width: `${globalProgress}%`,
                height: '100%',
                backgroundColor: getProgressColor(globalProgress),
                borderRadius: '999px',
                transition: 'width 0.3s ease',
              }}
            />
          </div>
        </div>

        {/* KPI */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
            gap: '12px',
            marginTop: '20px',
          }}
        >
          {/* Véhicules */}
          <div
            style={{
              backgroundColor: theme.colors.surfaceLight,
              borderRadius: theme.radius.sm,
              padding: '14px',
            }}
          >
            <div
              style={{
                color: theme.colors.textMuted,
                fontSize: '0.8rem',
                marginBottom: '5px',
              }}
            >
              🚗 Véhicules
            </div>

            <div
              style={{
                fontSize: '1.35rem',
                fontWeight: 'bold',
                color: theme.colors.text,
              }}
            >
              {globalStats.owned.toLocaleString()}
            </div>

            <div
              style={{
                fontSize: '0.8rem',
                color: theme.colors.textMuted,
              }}
            >
              sur {globalStats.total.toLocaleString()}
            </div>
          </div>

          {/* Mods */}
          <div
            style={{
              backgroundColor: theme.colors.surfaceLight,
              borderRadius: theme.radius.sm,
              padding: '14px',
            }}
          >
            <div
              style={{
                color: theme.colors.textMuted,
                fontSize: '0.8rem',
                marginBottom: '5px',
              }}
            >
              🔧 Modifications complètes
            </div>

            <div
              style={{
                fontSize: '1.35rem',
                fontWeight: 'bold',
                color: theme.colors.text,
              }}
            >
              {globalStats.modsComplete.toLocaleString()}
            </div>

            <div
              style={{
                fontSize: '0.8rem',
                color: theme.colors.textMuted,
              }}
            >
              véhicules full mods
            </div>
          </div>

          {/* Équipages */}
          <div
            style={{
              backgroundColor: theme.colors.surfaceLight,
              borderRadius: theme.radius.sm,
              padding: '14px',
            }}
          >
            <div
              style={{
                color: theme.colors.textMuted,
                fontSize: '0.8rem',
                marginBottom: '8px',
              }}
            >
              👨‍✈️ Équipages
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '14px',
                flexWrap: 'wrap',
              }}
            >
              {/* Base */}
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  fontSize: '1.35rem',
                  fontWeight: 'bold',
                  color: theme.colors.text,
                }}
              >
                <img
                  src={asset('/assets/img/icons/base_crew.png')}
                  alt="Équipage de base"
                  style={{
                    width: '26px',
                    height: '26px',
                    objectFit: 'contain',
                  }}
                />
                {globalStats.baseCrew.toLocaleString()}
              </div>

              {/* Expert */}
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  fontSize: '1.35rem',
                  fontWeight: 'bold',
                  color: theme.colors.text,
                }}
              >
                <img
                  src={asset('/assets/img/icons/expert_crew.png')}
                  alt="Équipage expert"
                  style={{
                    width: '26px',
                    height: '26px',
                    objectFit: 'contain',
                  }}
                />
                {globalStats.expertCrew.toLocaleString()}
              </div>

              {/* AS */}
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  fontSize: '1.35rem',
                  fontWeight: 'bold',
                  color: theme.colors.text,
                }}
              >
                <img
                  src={asset('/assets/img/icons/ace_crew.png')}
                  alt="Équipage AS"
                  style={{
                    width: '26px',
                    height: '26px',
                    objectFit: 'contain',
                  }}
                />
                {globalStats.aceCrew.toLocaleString()}
              </div>
            </div>

            <div
              style={{
                fontSize: '0.8rem',
                color: theme.colors.textMuted,
                marginTop: '6px',
              }}
            >
              base · expert · AS
            </div>
          </div>

          {/* Talismans */}
          <div
            style={{
              backgroundColor: theme.colors.surfaceLight,
              borderRadius: theme.radius.sm,
              padding: '14px',
            }}
          >
            <div
              style={{
                color: theme.colors.textMuted,
                fontSize: '0.8rem',
                marginBottom: '5px',
              }}
            >
            <img
              src={asset('/assets/img/icons/talisman_icon.svg')}
              alt="Talismans"
              style={{
                width: '26px',
                height: '26px',
                objectFit: 'contain',
                marginRight: '8px',
              }}
            />
            </div>

            <div
              style={{
                fontSize: '1.35rem',
                fontWeight: 'bold',
                color: theme.colors.text,
              }}
            >
              {globalStats.talismans.toLocaleString()}
            </div>

            <div
              style={{
                fontSize: '0.8rem',
                color: theme.colors.textMuted,
              }}
            >
              véhicules avec talisman
            </div>
          </div>
        </div>

        {/* Dépenses globales */}
        <div
          style={{
            display: 'flex',
            gap: '30px',
            flexWrap: 'wrap',
            marginTop: '20px',
            paddingTop: '16px',
            borderTop: `1px solid ${theme.colors.border}`,
          }}
        >
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              fontWeight: 'bold',
              color: theme.colors.text,
            }}
          >
            {globalTotals.sl.toLocaleString()}
            <SlIcon />
          </span>

          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              fontWeight: 'bold',
              color: theme.colors.text,
            }}
          >
            {globalTotals.rp.toLocaleString()}
            <RpIcon />
          </span>

          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              fontWeight: 'bold',
              color: theme.colors.accent,
            }}
          >
            {globalStats.totalGeSpent.toLocaleString()}
            <GeIcon />
          </span>
        </div>
      </div>

      {/* ========================================================= */}
      {/* BATTLELOG                                                 */}
      {/* ========================================================= */}
      <div
        style={{
          ...cardStyle,
          padding: '20px',
          marginBottom: '20px',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '12px',
            marginBottom: '12px',
          }}
        >
          <div style={{ fontWeight: 'bold', color: theme.colors.text }}>
            Battlelog
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                fontSize: '0.85rem',
                color: theme.colors.textMuted,
              }}
            >
              <span>Capital de départ :</span>
              <input
                type="number"
                step="1000"
                value={baseSl}
                onChange={(event) => {
                  const val = event.target.value;
                  setBaseSl(val === '' ? 0 : Number(val) || 0);
                }}
                style={{
                  width: '130px',
                  padding: '5px 8px',
                  borderRadius: theme.radius.sm,
                  border: `1px solid ${theme.colors.border}`,
                  background: theme.colors.surfaceLight,
                  color: theme.colors.text,
                  font: 'inherit',
                  fontWeight: '600',
                  textAlign: 'right',
                }}
              />
              <SlIcon size="1.1em" />
            </label>

            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                padding: '5px 10px',
                borderRadius: theme.radius.sm,
                background: theme.colors.surfaceLight,
                border: `1px solid ${theme.colors.border}`,
                fontSize: '0.85rem',
                color: theme.colors.text,
                fontWeight: '600',
              }}
            >
              <span style={{ color: theme.colors.textMuted, fontWeight: '400', marginRight: '6px' }}>
                Capital actuel :
              </span>
              {(baseSl + slHistory.reduce((sum, entry) => sum + entry.sl, 0) - totalAutomaticExpenses).toLocaleString('fr-FR')}
              <SlIcon size="1.1em" />
            </div>
          </div>
        </div>
        <textarea
          value={battleReportText}
          onChange={(event) => setBattleReportText(event.target.value)}
          onPaste={handleBattleReportPaste}
          placeholder="Colle un rapport de bataille…"
          rows={1}
          style={{
            width: '100%',
            boxSizing: 'border-box',
            height: '42px',
            minHeight: '42px',
            maxHeight: '42px',
            resize: 'none',
            overflow: 'hidden',
            padding: '8px 10px',
            borderRadius: theme.radius.sm,
            border: `1px solid ${theme.colors.border}`,
            background: theme.colors.surfaceLight,
            color: theme.colors.text,
            font: 'inherit',
          }}
        />
        {reportMessage && (
          <div role="status" style={{ color: theme.colors.textMuted, fontSize: '0.85rem', marginTop: '8px' }}>
            {reportMessage}
          </div>
        )}
        <button
          type="button"
          onClick={() => {
            setSlHistory((current) => current.slice(0, -1));
            setReportMessage('');
          }}
          disabled={slHistory.length === 0}
          style={{
            marginTop: '10px',
            padding: '7px 12px',
            borderRadius: theme.radius.sm,
            border: `1px solid ${theme.colors.border}`,
            background: theme.colors.surfaceLight,
            color: theme.colors.text,
            cursor: slHistory.length === 0 ? 'not-allowed' : 'pointer',
            opacity: slHistory.length === 0 ? 0.5 : 1,
            font: 'inherit',
            fontSize: '0.85rem',
          }}
        >
          Annuler le dernier ajout
        </button>

        {(slHistory.length > 0 || baseSl !== 0 || automaticExpenses.length > 0) && (() => {
          // Construction des points cumulés : point 0 = capital de départ, puis +SL à chaque bataille
          let runningCapital = baseSl;

          // Récupère les dépenses enregistrées dans l'arbre de progression.
          const allPurchases = Object.entries(progressData || {})
            .flatMap(([vehicleId, progress]) =>
              (progress.slPurchases || []).map((purchase) => ({
                ...purchase,
                vehicleId,
                dateMs: Date.parse(purchase.date),
                uniqueId: `${vehicleId}:${purchase.id}`,
              }))
            )
            .filter(
              (purchase) =>
                Number(purchase.amount) > 0 &&
                Number.isFinite(purchase.dateMs)
            )
            .sort((a, b) => a.dateMs - b.dateMs);

          // Les batailles sont classées par date d'enregistrement.
          // Les anciennes batailles sans date gardent leur ordre d'origine.
          const sortedBattles = [...slHistory].sort((a, b) => {
            const dateA = Date.parse(a.recordedAt);
            const dateB = Date.parse(b.recordedAt);

            if (!Number.isFinite(dateA) || !Number.isFinite(dateB)) return 0;
            return dateA - dateB;
          });

          const cumulativePoints = [
            {
              key: 'base-sl',
              isBase: true,
              capital: runningCapital,
              delta: 0,
              entry: null,
            },
          ];

          const processedPurchases = new Set();
          let previousBattleTime = -Infinity;

          const addExpenseGroup = (purchases, groupKey) => {
            if (purchases.length === 0) return;

            const total = purchases.reduce(
              (sum, purchase) => sum + Number(purchase.amount),
              0
            );

            runningCapital -= total;

            cumulativePoints.push({
              key: `expenses-${groupKey}`,
              isBase: false,
              isExpense: true,
              capital: runningCapital,
              delta: -total,
              purchases,
              total,
            });
          };

          sortedBattles.forEach((entry) => {
            const battleTime = Date.parse(entry.recordedAt);

            if (Number.isFinite(battleTime)) {
              const purchasesBetweenBattles = allPurchases.filter(
                (purchase) =>
                  !processedPurchases.has(purchase.uniqueId) &&
                  purchase.dateMs > previousBattleTime &&
                  purchase.dateMs < battleTime
              );

              purchasesBetweenBattles.forEach((purchase) =>
                processedPurchases.add(purchase.uniqueId)
              );

              addExpenseGroup(purchasesBetweenBattles, `before-${entry.session}`);
              previousBattleTime = battleTime;
            }

            runningCapital += Number(entry.sl) || 0;

            cumulativePoints.push({
              key: `battle-${entry.session}`,
              isBase: false,
              isExpense: false,
              capital: runningCapital,
              delta: Number(entry.sl) || 0,
              entry,
            });
          });

          // Les dépenses effectuées après la dernière bataille sont également visibles.
          const remainingPurchases = allPurchases.filter(
            (purchase) => !processedPurchases.has(purchase.uniqueId)
          );

          addExpenseGroup(remainingPurchases, 'after-last-battle');

          const capitals = cumulativePoints.map((p) => p.capital);
          const minCap = Math.min(...capitals);
          const maxCap = Math.max(...capitals);
          const span = maxCap - minCap;
          const padRange = span === 0 ? Math.max(Math.abs(maxCap) * 0.05, 10000) : span * 0.12;
          const yMin = minCap - padRange;
          const yMax = maxCap + padRange;
          const yRange = Math.max(yMax - yMin, 1);

          const defaultMainMinWidth = Math.max(320, cumulativePoints.length * 56);
          const effectiveMainMinWidth = Math.max(defaultMainMinWidth, mainChartSize.minWidth || 0);
          const isMainResized = mainChartSize.height !== 220 || mainChartSize.minWidth > 0;

          const width = effectiveMainMinWidth;
          const height = mainChartSize.height;
          const padLeft = 92;
          const padRight = 24;
          const padTop = 22;
          const padBottom = 24;
          const plotW = Math.max(width - padLeft - padRight, 10);
          const plotH = Math.max(height - padTop - padBottom, 10);

          // Échelle dynamique adaptée au zoom / étirement vertical
          const { ticks: yTicks, step: yStep } = computeNiceTicks(yMin, yMax, plotH);

          const getPointCoords = (pt, index) => {
            const x = cumulativePoints.length === 1
              ? padLeft + plotW / 2
              : padLeft + (index * plotW) / (cumulativePoints.length - 1);
            const y = padTop + plotH - ((pt.capital - yMin) / yRange) * plotH;
            return { x, y };
          };

          const baseY = padTop + plotH - ((baseSl - yMin) / yRange) * plotH;
          const polylinePoints = cumulativePoints
            .map((pt, index) => {
              const { x, y } = getPointCoords(pt, index);
              return `${x},${y}`;
            })
            .join(' ');
          const firstX = getPointCoords(cumulativePoints[0], 0).x;
          const lastX = getPointCoords(cumulativePoints[cumulativePoints.length - 1], cumulativePoints.length - 1).x;
          const areaPoints = `${firstX},${padTop + plotH} ${polylinePoints} ${lastX},${padTop + plotH}`;

          const tooltipRowDivider = '1px solid rgba(255, 255, 255, 0.18)';
          const selectedBattle = slHistory.find((entry) => String(entry.session) === String(pinnedBattleSession));

          return (
            <div style={{ marginTop: '18px' }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '8px',
                  marginBottom: '8px',
                }}
              >
                <div style={{ color: theme.colors.textMuted, fontSize: '0.85rem' }}>
                  {slHistory.length} bataille{slHistory.length > 1 ? 's' : ''} enregistrée{slHistory.length > 1 ? 's' : ''} · Échelle : {yStep.toLocaleString('fr-FR')} SL / palier
                </div>

                {isMainResized && (
                  <button
                    type="button"
                    onClick={() => setMainChartSize({ height: 220, minWidth: 0 })}
                    title="Réinitialiser la taille du graphique"
                    style={{
                      padding: '4px 10px',
                      borderRadius: theme.radius.sm,
                      border: `1px solid ${theme.colors.border}`,
                      backgroundColor: theme.colors.surfaceLight,
                      color: theme.colors.textMuted,
                      cursor: 'pointer',
                      fontSize: '0.78rem',
                    }}
                  >
                    ↺ Taille
                  </button>
                )}
              </div>

              <div
                style={{
                  position: 'relative',
                  backgroundColor: theme.colors.surfaceLight,
                  border: `1px solid ${theme.colors.border}`,
                  borderRadius: theme.radius.md,
                  padding: '10px 12px 18px 12px',
                  userSelect: 'none',
                }}
              >
                <div style={{ width: '100%', overflowX: 'auto' }}>
                  <div style={{ position: 'relative', width: '100%', minWidth: `${effectiveMainMinWidth}px` }}>
                    <svg
                      viewBox={`0 0 ${width} ${height}`}
                      style={{ width: '100%', height: `${height}px`, display: 'block' }}
                      role="img"
                      aria-label="Évolution du capital SL par bataille"
                    >
                      <defs>
                        <linearGradient id="slCapitalAreaGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor={theme.colors.accent} stopOpacity="0.28" />
                          <stop offset="100%" stopColor={theme.colors.accent} stopOpacity="0.02" />
                        </linearGradient>
                      </defs>

                      {/* Axe vertical Y */}
                      <line
                        x1={padLeft}
                        y1={padTop}
                        x2={padLeft}
                        y2={padTop + plotH}
                        stroke={theme.colors.border}
                      />

                      {/* Graduations dynamiques de l'échelle SL selon le zoom/étirement */}
                      {yTicks.map((tickVal) => {
                        const tickY = padTop + plotH - ((tickVal - yMin) / yRange) * plotH;
                        return (
                          <g key={`ytick-${tickVal}`}>
                            <line
                              x1={padLeft}
                              y1={tickY}
                              x2={width - padRight}
                              y2={tickY}
                              stroke="rgba(255, 255, 255, 0.14)"
                              strokeDasharray="3 3"
                            />
                            <line
                              x1={padLeft - 4}
                              y1={tickY}
                              x2={padLeft}
                              y2={tickY}
                              stroke={theme.colors.textMuted}
                            />
                            <text
                              x={padLeft - 8}
                              y={tickY}
                              textAnchor="end"
                              dominantBaseline="middle"
                              fill={theme.colors.textMuted}
                              fontSize="11"
                            >
                              {tickVal.toLocaleString('fr-FR')} SL
                            </text>
                          </g>
                        );
                      })}

                      {/* Ligne de référence du capital de départ */}
                      <line
                        x1={padLeft}
                        y1={baseY}
                        x2={width - padRight}
                        y2={baseY}
                        stroke={theme.colors.accent}
                        strokeOpacity="0.45"
                        strokeDasharray="5 4"
                      />

                      {/* Axe bas */}
                      <line
                        x1={padLeft}
                        y1={padTop + plotH}
                        x2={width - padRight}
                        y2={padTop + plotH}
                        stroke={theme.colors.border}
                      />

                      {/* Aire sous la courbe */}
                      {cumulativePoints.length > 1 && (
                        <polygon points={areaPoints} fill="url(#slCapitalAreaGrad)" />
                      )}

                      {/* Courbe du capital cumulé */}
                      {cumulativePoints.length > 1 && (
                        <polyline
                          points={polylinePoints}
                          fill="none"
                          stroke={theme.colors.accent}
                          strokeWidth="2.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      )}

                      {/* Points : point 0 = capital initial, points suivants = capital cumulé ou dépenses */}
                      {cumulativePoints.map((pt, index) => {
                        const { x, y } = getPointCoords(pt, index);
                        if (pt.isBase) {
                          return (
                            <g key={pt.key}>
                              <circle
                                cx={x}
                                cy={y}
                                r="5.5"
                                fill={theme.colors.surface}
                                stroke={theme.colors.accent}
                                strokeWidth="2.5"
                              />
                              <title>{`Capital de départ : ${pt.capital.toLocaleString('fr-FR')} SL`}</title>
                            </g>
                          );
                        }

                        if (pt.isExpense) {
                          const isPinned = pinnedExpenseKey === pt.key;

                          return (
                            <circle
                              key={pt.key}
                              data-expense-point="true"
                              cx={x}
                              cy={y}
                              r={isPinned ? '9' : '7'}
                              fill={isPinned ? '#fff' : theme.colors.danger}
                              stroke={isPinned ? theme.colors.danger : theme.colors.background}
                              strokeWidth={isPinned ? '3' : '2'}
                              style={{
                                cursor: 'pointer',
                                transition: 'r 0.15s ease',
                              }}
                              onMouseEnter={(event) => {
                                openExpenseTooltip(pt, event.clientX, event.clientY);
                              }}
                              onMouseMove={(event) => {
                                if (pinnedExpenseKey !== pt.key) {
                                  openExpenseTooltip(pt, event.clientX, event.clientY);
                                }
                              }}
                              onMouseLeave={() => {
                                if (pinnedExpenseKey !== pt.key) {
                                  scheduleCloseExpenseTooltip();
                                }
                              }}
                              onClick={(event) => {
                                event.stopPropagation();

                                if (pinnedExpenseKey === pt.key) {
                                  setPinnedExpenseKey(null);
                                  setHoveredExpense(null);
                                } else {
                                  setPinnedExpenseKey(pt.key);
                                  openExpenseTooltip(pt, event.clientX, event.clientY);
                                }
                              }}
                              onFocus={(event) => {
                                const rect = event.currentTarget.getBoundingClientRect();
                                openExpenseTooltip(
                                  pt,
                                  rect.left + rect.width / 2,
                                  rect.top
                                );
                              }}
                              onBlur={() => {
                                if (pinnedExpenseKey !== pt.key) {
                                  scheduleCloseExpenseTooltip();
                                }
                              }}
                              tabIndex="0"
                              role="button"
                              aria-label="Afficher le détail des dépenses"
                            />
                          );
                        }

                        const entry = pt.entry;
                        const cleanBattleName = String(entry.battle || 'Bataille').replace(/temps joué\s*:?[^\n]*/ig, '').trim();
                        const cleanResearchedVehicle = String(entry.researchedVehicle || '').replace(/\s*[:：]\s*[\d\s\u00a0\u202f.,]+\s*RP\s*$/i, '').trim();
                        const tooltip = [
                          cleanBattleName,
                          `Capital SL : ${pt.capital.toLocaleString('fr-FR')}`,
                          `Bataille : ${entry.sl >= 0 ? '+' : ''}${entry.sl.toLocaleString('fr-FR')} SL`,
                          `${cleanResearchedVehicle} : ${entry.targetRp.toLocaleString('fr-FR')} RP`,
                          ...entry.vehicleLines.map((vehicle) => `${vehicle.name} : ${vehicle.rp.toLocaleString('fr-FR')} RP`),
                          `Tous les véhicules : ${entry.allVehicleRp.toLocaleString('fr-FR')} RP`,
                        ].join('\n');
                        const isPinned = pinnedBattleSession === entry.session;
                        const isNegative = entry.sl < 0;

                        return (
                          <circle
                            key={pt.key}
                            data-battle-point="true"
                            cx={x}
                            cy={y}
                            r={isPinned ? '8' : '6'}
                            fill={isPinned ? '#fff' : (isNegative ? theme.colors.danger : theme.colors.accent)}
                            stroke={isPinned ? theme.colors.accent : theme.colors.background}
                            strokeWidth={isPinned ? '3' : '2'}
                            style={{ cursor: 'pointer', transition: 'r 0.15s ease' }}
                            onMouseEnter={(event) => {
                              openBattleTooltip(entry, event.clientX, event.clientY, pt.capital);
                            }}
                            onMouseMove={(event) => {
                              if (!battleTooltipRef.current?.matches(':hover')) {
                                openBattleTooltip(entry, event.clientX, event.clientY, pt.capital);
                              }
                            }}
                            onMouseLeave={() => {
                              scheduleCloseBattleTooltip();
                            }}
                            onClick={() => {
                              if (pinnedBattleSession === entry.session) {
                                setPinnedBattleSession(null);
                              } else {
                                setPinnedBattleSession(entry.session);
                                setHoveredBarIndex(null);
                              }
                            }}
                            onFocus={(event) => {
                              const rect = event.currentTarget.getBoundingClientRect();
                              openBattleTooltip(entry, rect.left + rect.width / 2, rect.top, pt.capital);
                            }}
                            onBlur={() => {
                              scheduleCloseBattleTooltip();
                            }}
                            tabIndex="0"
                            role="button"
                            aria-label={`${tooltip}. Cliquer pour afficher le graphique détaillé.`}
                          />
                        );
                      })}
                    </svg>
                  </div>
                </div>

                {/* Poignée de redimensionnement libre du graphique principal */}
                <div
                  onPointerDown={(e) => {
                    const containerWidth = e.currentTarget.parentElement?.getBoundingClientRect().width || effectiveMainMinWidth;
                    startMainChartResize(e, mainChartSize.height, Math.max(effectiveMainMinWidth, Math.round(containerWidth)));
                  }}
                  title="Glisser pour étirer en largeur et en hauteur"
                  style={{
                    position: 'absolute',
                    right: '4px',
                    bottom: '4px',
                    width: '18px',
                    height: '18px',
                    cursor: 'nwse-resize',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: theme.colors.textMuted,
                    fontSize: '0.85rem',
                    lineHeight: 1,
                    touchAction: 'none',
                  }}
                >
                  ◢
                </div>

                {/* Fenêtre flottante uniquement au survol du point ou de la bulle */}
                {hoveredBattle && (() => {
                  const cleanResearchedName = String(hoveredBattle.entry.researchedVehicle || '')
                    .replace(/\s*[:：]\s*[\d\s\u00a0\u202f.,]+\s*RP\s*$/i, '')
                    .trim();

                  let playTime = hoveredBattle.entry.playTime;
                  let playTimeRp = hoveredBattle.entry.playTimeRp;
                  if (!playTime) {
                    const legacyPt = hoveredBattle.entry.vehicleLines.find((v) => /^Temps\s+Jou[ée]/i.test(v.name));
                    if (legacyPt) {
                      const mins = legacyPt.name.replace(/^Temps\s+Jou[ée]\s*/i, '').trim();
                      const rawDigits = String(legacyPt.rp || '');
                      if (mins && rawDigits.length > 2) {
                        playTime = `${mins}:${rawDigits.slice(0, 2)}`;
                        playTimeRp = Number(rawDigits.slice(2)) || 0;
                      }
                    }
                  }

                  const cleanVehicleLines = hoveredBattle.entry.vehicleLines.filter(
                    (v) =>
                      !/^Temps\s+Jou[ée]/i.test(v.name) &&
                      !/\d+%/.test(v.name) &&
                      v.name.trim().toLowerCase() !== cleanResearchedName.toLowerCase()
                  );

                  return (
                    <div
                      role="tooltip"
                      data-battle-tooltip="true"
                      ref={battleTooltipRef}
                      onMouseEnter={() => {
                        if (tooltipCloseTimeoutRef.current) {
                          clearTimeout(tooltipCloseTimeoutRef.current);
                          tooltipCloseTimeoutRef.current = null;
                        }
                      }}
                      onMouseLeave={() => {
                        scheduleCloseBattleTooltip();
                      }}
                      style={{
                        position: 'fixed',
                        left: `${Math.max(8, Math.min(hoveredBattle.clientX + 14, (typeof window !== 'undefined' ? window.innerWidth : 1200) - 310))}px`,
                        top: `${Math.max(8, Math.min(hoveredBattle.clientY - 12, (typeof window !== 'undefined' ? window.innerHeight : 800) - 240))}px`,
                        zIndex: 20,
                        minWidth: '230px',
                        maxWidth: 'min(300px, calc(100vw - 16px))',
                        maxHeight: 'min(320px, calc(100vh - 16px))',
                        overflowY: 'auto',
                        padding: '8px 12px',
                        borderRadius: theme.radius.sm,
                        border: `1px solid ${theme.colors.border}`,
                        background: theme.colors.surface,
                        color: theme.colors.text,
                        boxShadow: '0 4px 14px rgba(0,0,0,0.25)',
                        fontSize: '0.8rem',
                        lineHeight: 1.45,
                        whiteSpace: 'pre-line',
                        pointerEvents: 'auto',
                      }}
                    >
                      <div style={{ display: 'flex', flexDirection: 'column' }}>
                        {/* Capital cumulé après cette partie */}
                        {hoveredBattle.capitalAfter !== null && (
                          <div
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              gap: '12px',
                              padding: '5px 0',
                              borderBottom: tooltipRowDivider,
                            }}
                          >
                            <span style={{ minWidth: 0, overflowWrap: 'anywhere', textAlign: 'left', color: theme.colors.accent }}>
                              Capital SL
                            </span>
                            <span style={{ display: 'inline-flex', alignItems: 'center', flexShrink: 0, fontWeight: '700', color: theme.colors.accent }}>
                              {hoveredBattle.capitalAfter.toLocaleString('fr-FR')}
                              <SlIcon size="1.15em" />
                            </span>
                          </div>
                        )}

                        {/* Bloc SL de la bataille */}
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: '12px',
                            padding: '5px 0',
                            borderBottom: tooltipRowDivider,
                          }}
                        >
                          <span style={{ minWidth: 0, overflowWrap: 'anywhere', textAlign: 'left' }}>
                            SL gagnés
                          </span>
                          <span style={{ display: 'inline-flex', alignItems: 'center', flexShrink: 0, fontWeight: '600' }}>
                            {hoveredBattle.entry.sl >= 0 ? '+' : ''}
                            {hoveredBattle.entry.sl.toLocaleString('fr-FR')}
                            <SlIcon size="1.15em" />
                          </span>
                        </div>

                        {/* Bloc Temps Joué */}
                        {playTime && playTimeRp != null && (
                          <div
                            style={{
                              display: 'grid',
                              gridTemplateColumns: '1fr auto 1fr',
                              alignItems: 'center',
                              gap: '8px',
                              padding: '5px 0',
                              borderBottom: tooltipRowDivider,
                            }}
                          >
                            <span style={{ textAlign: 'left' }}>Temps Joué</span>
                            <span style={{ textAlign: 'center', color: theme.colors.textMuted }}>
                              {playTime}
                            </span>
                            <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'flex-end', fontWeight: '600' }}>
                              {playTimeRp.toLocaleString('fr-FR')}
                              <RpIcon size="1.15em" />
                            </span>
                          </div>
                        )}

                        {/* Bloc Véhicule recherché */}
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: '12px',
                            padding: '5px 0',
                            borderBottom: cleanVehicleLines.length > 0 ? tooltipRowDivider : 'none',
                          }}
                        >
                          <span style={{ minWidth: 0, overflowWrap: 'anywhere', textAlign: 'left' }}>
                            {cleanResearchedName}
                          </span>
                          <span style={{ display: 'inline-flex', alignItems: 'center', flexShrink: 0, fontWeight: '600' }}>
                            {hoveredBattle.entry.targetRp.toLocaleString('fr-FR')}
                            <RpIcon size="1.15em" />
                          </span>
                        </div>

                        {/* Blocs Véhicules joués */}
                        {cleanVehicleLines.map((vehicle, index) => {
                          const isLast = index === cleanVehicleLines.length - 1;
                          return (
                            <div
                              key={`${vehicle.name}-${index}`}
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                gap: '12px',
                                padding: '5px 0',
                                borderBottom: isLast ? 'none' : tooltipRowDivider,
                              }}
                            >
                              <span style={{ minWidth: 0, overflowWrap: 'anywhere', textAlign: 'left' }}>
                                {vehicle.name}
                              </span>
                              <span style={{ display: 'inline-flex', alignItems: 'center', flexShrink: 0, fontWeight: '600' }}>
                                {vehicle.rp.toLocaleString('fr-FR')}
                                <RpIcon size="1.15em" />
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}

                {/* Fenêtre flottante des dépenses entre les batailles */}
                {hoveredExpense && (() => {
                  const point = hoveredExpense.point;

                  const isPinned = pinnedExpenseKey === point.key;

                  return (
                    <div
                      role="tooltip"
                      data-expense-tooltip="true"
                      onMouseEnter={() => {
                        if (tooltipCloseTimeoutRef.current) {
                          clearTimeout(tooltipCloseTimeoutRef.current);
                          tooltipCloseTimeoutRef.current = null;
                        }
                      }}
                      onMouseLeave={() => {
                        if (!isPinned) {
                          scheduleCloseExpenseTooltip();
                        }
                      }}
                      style={{
                        position: 'fixed',
                        left: `${Math.max(
                          8,
                          Math.min(
                            hoveredExpense.clientX + 14,
                            window.innerWidth - 310
                          )
                        )}px`,
                        top: `${Math.max(
                          8,
                          Math.min(
                            hoveredExpense.clientY - 12,
                            window.innerHeight - 240
                          )
                        )}px`,
                        zIndex: 20,
                        minWidth: '230px',
                        maxWidth: 'min(300px, calc(100vw - 16px))',
                        maxHeight: 'min(320px, calc(100vh - 16px))',
                        overflowY: 'auto',
                        padding: '8px 12px',
                        borderRadius: theme.radius.sm,
                        border: `1px solid ${theme.colors.border}`,
                        background: theme.colors.surface,
                        color: theme.colors.text,
                        boxShadow: '0 4px 14px rgba(0,0,0,0.25)',
                        fontSize: '0.8rem',
                        lineHeight: 1.45,
                        pointerEvents: 'auto',
                      }}
                    >
                      <div style={{
                        display: 'flex',
                        flexDirection: 'column',
                      }}>

                        <div style={{
                          fontWeight: '700',
                          padding: '5px 0',
                          borderBottom: '1px solid rgba(255,255,255,0.18)',
                        }}>
                          Dépenses entre les batailles
                        </div>

                        {point.purchases.map((purchase, index) => (
                          <div
                            key={purchase.uniqueId || purchase.id || index}
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              gap: '12px',
                              padding: '5px 0',
                              borderBottom: '1px solid rgba(255,255,255,0.18)',
                            }}
                          >
                            <span style={{
                              minWidth: 0,
                              overflowWrap: 'anywhere',
                              textAlign: 'left',
                            }}>
                              {purchase.name}
                            </span>

                            <span style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              flexShrink: 0,
                              fontWeight: '600',
                              color: theme.colors.danger,
                            }}>
                              -{Number(purchase.amount).toLocaleString('fr-FR')}
                              <SlIcon size="1.15em" />
                            </span>
                          </div>
                        ))}

                        <div style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: '12px',
                          padding: '6px 0',
                          borderBottom: '1px solid rgba(255,255,255,0.18)',
                          fontWeight: '700',
                        }}>
                          <span>Total dépensé</span>

                          <span style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            color: theme.colors.danger,
                          }}>
                            -{point.total.toLocaleString('fr-FR')}
                            <SlIcon size="1.15em" />
                          </span>
                        </div>

                        <div style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: '12px',
                          padding: '6px 0',
                          fontWeight: '700',
                          color: theme.colors.accent,
                        }}>
                          <span>Capital restant</span>

                          <span style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                          }}>
                            {point.capital.toLocaleString('fr-FR')}
                            <SlIcon size="1.15em" />
                          </span>
                        </div>

                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* ===================================================== */}
              {/* GRAPHIQUE EN BARRES AU CLIC SUR UN POINT (RP)         */}
              {/* ===================================================== */}
              {selectedBattle && (() => {
                const cleanResearchedName = String(selectedBattle.researchedVehicle || '')
                  .replace(/\s*[:：]\s*[\d\s\u00a0\u202f.,]+\s*RP\s*$/i, '')
                  .trim();

                // Données onglet "Par char"
                const charItems = selectedBattle.vehicleLines
                  .filter(
                    (v) =>
                      !/^Temps\s+Jou[ée]/i.test(v.name) &&
                      !/\d+%/.test(v.name) &&
                      v.name.trim().toLowerCase() !== cleanResearchedName.toLowerCase() &&
                      v.rp > 0
                  )
                  .map((v) => {
                    const vehicleOnly = v.name.split(/\s+-\s+/)[0].trim();
                    const shortLabel = vehicleOnly
                      .replace(/^Begleitpanzer\s+/i, 'Begleit ')
                      .replace(/\s+TOW$/i, '')
                      .replace(/\s*\([^)]+\)\s*/g, '')
                      .trim();
                    return {
                      label: shortLabel.length > 13 ? `${shortLabel.slice(0, 12)}…` : shortLabel,
                      fullName: v.name,
                      value: v.rp,
                    };
                  })
                  .sort((a, b) => b.value - a.value);

                // Données onglet "Par action"
                const actionItems = (selectedBattle.actionLines || [])
                  .filter((a) => a.rp > 0)
                  .map((a) => ({
                    label: getShortActionLabel(a.name),
                    fullName: a.name,
                    value: a.rp,
                  }))
                  .sort((a, b) => b.value - a.value);

                const activeTab = actionItems.length === 0 ? 'Par char' : chartTab;
                const activeData = activeTab === 'Par action' ? actionItems : charItems;

                if (activeData.length === 0) return null;

                const rawMaxVal = Math.max(...activeData.map((d) => d.value), 1);
                const step = 500;
                const maxVal = Math.max(step, Math.ceil(rawMaxVal / step) * step);
                const gridLevels = [];
                for (let v = step; v <= maxVal; v += step) {
                  gridLevels.push(v);
                }
                const hoveredItem = hoveredBarIndex !== null ? activeData[hoveredBarIndex] : null;
                const defaultMinWidth = Math.max(360, activeData.length * 76);
                const effectiveMinWidth = Math.max(defaultMinWidth, chartSize.minWidth || 0);
                const isResized = chartSize.height !== 185 || chartSize.minWidth > 0;

                return (
                  <div
                    data-battle-chart="true"
                    style={{
                      position: 'relative',
                      marginTop: '18px',
                      padding: '18px 20px 22px 20px',
                      backgroundColor: theme.colors.surfaceLight,
                      border: `1px solid ${theme.colors.border}`,
                      borderRadius: theme.radius.md,
                      userSelect: 'none',
                    }}
                  >
                    {/* En-tête du graphique */}
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: '12px',
                        marginBottom: '14px',
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 'bold', fontSize: '1rem', color: theme.colors.text }}>
                          Répartition des RP de la partie
                        </div>
                        <div style={{ fontSize: '0.8rem', color: theme.colors.textMuted, marginTop: '2px' }}>
                          {selectedBattle.battle}
                        </div>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        {['Par char', 'Par action'].map((tab) => {
                          const disabled = tab === 'Par action' && actionItems.length === 0;
                          const isActive = activeTab === tab;
                          return (
                            <button
                              key={tab}
                              type="button"
                              disabled={disabled}
                              onClick={() => {
                                setChartTab(tab);
                                setHoveredBarIndex(null);
                              }}
                              style={{
                                padding: '6px 12px',
                                borderRadius: theme.radius.sm,
                                border: isActive
                                  ? `1px solid ${theme.colors.accent}`
                                  : `1px solid ${theme.colors.border}`,
                                backgroundColor: isActive ? theme.colors.accent : theme.colors.surface,
                                color: isActive ? theme.colors.background : theme.colors.textMuted,
                                fontWeight: isActive ? '600' : '400',
                                fontSize: '0.8rem',
                                cursor: disabled ? 'not-allowed' : 'pointer',
                                opacity: disabled ? 0.45 : 1,
                                transition: 'all 0.15s ease',
                              }}
                            >
                              {tab}
                            </button>
                          );
                        })}

                        {isResized && (
                          <button
                            type="button"
                            onClick={() => setChartSize({ height: 185, minWidth: 0 })}
                            title="Réinitialiser la taille du graphique"
                            style={{
                              padding: '6px 10px',
                              borderRadius: theme.radius.sm,
                              border: `1px solid ${theme.colors.border}`,
                              backgroundColor: theme.colors.surface,
                              color: theme.colors.textMuted,
                              cursor: 'pointer',
                              fontSize: '0.8rem',
                            }}
                          >
                            ↺ Taille
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => {
                            setPinnedBattleSession(null);
                          }}
                          title="Fermer le graphique"
                          style={{
                            padding: '6px 10px',
                            borderRadius: theme.radius.sm,
                            border: `1px solid ${theme.colors.border}`,
                            backgroundColor: theme.colors.surface,
                            color: theme.colors.textMuted,
                            cursor: 'pointer',
                            fontSize: '0.8rem',
                          }}
                        >
                          ✕
                        </button>
                      </div>
                    </div>

                    {/* Détail au survol d'une barre (hauteur fixe pour éviter tout décalage) */}
                    <div
                      style={{
                        height: '22px',
                        marginBottom: '10px',
                        display: 'flex',
                        alignItems: 'center',
                        fontSize: '0.82rem',
                        color: theme.colors.accent,
                        fontWeight: '600',
                        visibility: hoveredItem ? 'visible' : 'hidden',
                      }}
                    >
                      {hoveredItem && (
                        <>
                          {hoveredItem.fullName} : {hoveredItem.value.toLocaleString('fr-FR')}
                          <RpIcon size="1.15em" />
                        </>
                      )}
                    </div>

                    {/* Zone des barres */}
                    <div style={{ overflowX: 'auto', paddingBottom: '4px' }}>
                      <div style={{ paddingTop: '24px', minWidth: `${effectiveMinWidth}px` }}>
                        <div
                          style={{
                            position: 'relative',
                            display: 'flex',
                            alignItems: 'flex-end',
                            gap: '12px',
                            height: `${chartSize.height}px`,
                            padding: '0 64px 0 10px',
                            borderBottom: `1px solid ${theme.colors.border}`,
                          }}
                        >
                          {/* Lignes de repère tous les 500 points (alignées exactement sur la hauteur des barres) */}
                          {gridLevels.map((level) => {
                            const levelPercent = (level / maxVal) * 100;
                            return (
                              <div
                                key={`grid-${level}`}
                                style={{
                                  position: 'absolute',
                                  left: 0,
                                  right: 0,
                                  bottom: `${levelPercent}%`,
                                  borderTop: '1px dashed rgba(255, 255, 255, 0.22)',
                                  pointerEvents: 'none',
                                  zIndex: 1,
                                }}
                              >
                                <span
                                  style={{
                                    position: 'absolute',
                                    right: '4px',
                                    top: '0',
                                    transform: 'translateY(-50%)',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    fontSize: '0.7rem',
                                    color: theme.colors.textMuted,
                                    backgroundColor: theme.colors.surfaceLight,
                                    padding: '0 4px',
                                    borderRadius: '4px',
                                  }}
                                >
                                  {level.toLocaleString('fr-FR')}
                                  <RpIcon size="1em" />
                                </span>
                              </div>
                            );
                          })}

                          {activeData.map((item, idx) => {
                            const heightPct = (item.value / maxVal) * 100;
                            const isBarHovered = hoveredBarIndex === idx;
                            return (
                              <div
                                key={`${item.fullName}-${idx}`}
                                onMouseEnter={() => setHoveredBarIndex(idx)}
                                onMouseLeave={() => setHoveredBarIndex(null)}
                                style={{
                                  position: 'relative',
                                  flex: 1,
                                  minWidth: '58px',
                                  height: '100%',
                                  display: 'flex',
                                  flexDirection: 'column',
                                  justifyContent: 'flex-end',
                                  alignItems: 'center',
                                  cursor: 'pointer',
                                  zIndex: 2,
                                }}
                              >
                                {/* Barre */}
                                <div
                                  style={{
                                    position: 'relative',
                                    width: '100%',
                                    maxWidth: '48px',
                                    height: `${heightPct}%`,
                                    minHeight: '3px',
                                    backgroundColor: isBarHovered ? '#58a6ff' : theme.colors.accent,
                                    borderRadius: '6px 6px 0 0',
                                    transition: 'background-color 0.15s ease',
                                    boxShadow: isBarHovered ? '0 0 12px rgba(88, 166, 255, 0.35)' : 'none',
                                  }}
                                >
                                  {/* Valeur au-dessus de la barre sans décaler l'échelle */}
                                  <div
                                    style={{
                                      position: 'absolute',
                                      bottom: '100%',
                                      left: '50%',
                                      transform: 'translateX(-50%)',
                                      marginBottom: '4px',
                                      fontSize: '0.74rem',
                                      fontWeight: '600',
                                      color: isBarHovered ? theme.colors.accent : theme.colors.text,
                                      whiteSpace: 'nowrap',
                                    }}
                                  >
                                    {item.value.toLocaleString('fr-FR')}
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        {/* Libellés axe X */}
                        <div
                          style={{
                            display: 'flex',
                            gap: '12px',
                            padding: '8px 64px 0 10px',
                          }}
                        >
                          {activeData.map((item, idx) => (
                            <div
                              key={`label-${item.fullName}-${idx}`}
                              title={item.fullName}
                              style={{
                                flex: 1,
                                minWidth: '58px',
                                textAlign: 'center',
                                fontSize: '0.75rem',
                                color: hoveredBarIndex === idx ? theme.colors.text : theme.colors.textMuted,
                                fontWeight: hoveredBarIndex === idx ? '600' : '400',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {item.label}
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Poignée de redimensionnement en bas à droite */}
                    <div
                      onPointerDown={(e) => {
                        const containerWidth = e.currentTarget.parentElement?.getBoundingClientRect().width || effectiveMinWidth;
                        startChartResize(e, chartSize.height, Math.max(effectiveMinWidth, Math.round(containerWidth)));
                      }}
                      title="Glisser pour étirer en largeur et en hauteur"
                      style={{
                        position: 'absolute',
                        right: '4px',
                        bottom: '4px',
                        width: '18px',
                        height: '18px',
                        cursor: 'nwse-resize',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: theme.colors.textMuted,
                        fontSize: '0.85rem',
                        lineHeight: 1,
                        touchAction: 'none',
                      }}
                    >
                      ◢
                    </div>
                  </div>
                );
              })()}
            </div>
          );
        })()}
      </div>

      {/* ========================================================= */}
      {/* FILTRES UNIFIÉS                                          */}
      {/* ========================================================= */}

      <div
        style={{
          marginBottom: '20px',
          padding: '15px',
          backgroundColor: theme.colors.surface,
          border: `1px solid ${theme.colors.border}`,
          borderRadius: theme.radius.md,
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '10px',
            marginBottom: '10px',
          }}
        >
          <div
            style={{
              fontWeight: 'bold',
              color: theme.colors.text,
              textTransform: 'uppercase',
              letterSpacing: '0.06em',
              fontSize: '0.85rem',
            }}
          >
            Filtrer par
            {activeFiltersCount > 0 && (
              <span style={{ marginLeft: '8px', fontSize: '0.7rem', color: theme.colors.accent }}>
                ({activeFiltersCount} actif{activeFiltersCount > 1 ? 's' : ''})
              </span>
            )}
          </div>

          <button
            onClick={resetFilters}
            style={{
              padding: '6px 14px',
              borderRadius: theme.radius.sm,
              border: `1px solid ${theme.colors.border}`,
              background: activeFiltersCount > 0 ? theme.colors.danger : 'transparent',
              color: activeFiltersCount > 0 ? '#fff' : theme.colors.textMuted,
              cursor: 'pointer',
              fontWeight: '600',
              fontSize: '0.8rem',
              transition: 'all 0.15s ease',
              opacity: activeFiltersCount > 0 ? 1 : 0.5,
            }}
          >
            ↺ Réinitialiser
          </button>
        </div>

        {/* Pays */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '6px',
            marginBottom: '12px',
          }}
        >
          <button
            onClick={() => setFilterCountry('all')}
            style={getFilterButtonStyle(filterCountry === 'all')}
          >
            Tous
          </button>

          {COUNTRIES.map((country) => (
            <button
              key={country.name}
              onClick={() => setFilterCountry(country.name)}
              style={getFilterButtonStyle(
                filterCountry === country.name
              )}
            >
              <img
                src={country.flag}
                alt=""
                style={{
                  width: '20px',
                  marginRight: '5px',
                  verticalAlign: 'middle',
                }}
              />
              {country.name}
            </button>
          ))}
        </div>

        {/* Types */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '6px',
            marginBottom: '12px',
          }}
        >
          <button
            onClick={() => setFilterType('all')}
            style={getFilterButtonStyle(filterType === 'all')}
          >
            Tous
          </button>

          {VEHICLE_TYPES.map((vehicleType) => (
            <button
              key={vehicleType.key}
              onClick={() => setFilterType(vehicleType.key)}
              style={getFilterButtonStyle(
                filterType === vehicleType.key
              )}
            >
              <img
                src={vehicleType.icon}
                alt=""
                style={{
                  width: '20px',
                  height: '20px',
                  marginRight: '5px',
                  verticalAlign: 'middle',
                }}
              />
              {vehicleType.type}
            </button>
          ))}
        </div>

        {/* Rangs */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '6px',
            marginBottom: '12px',
          }}
        >
          <span
            style={{
              display: 'flex',
              alignItems: 'center',
              marginRight: '5px',
              fontWeight: '600',
              color: theme.colors.textMuted,
            }}
          >
            Rang :
          </span>

          <button
            onClick={() => setFilterRank('all')}
            style={getFilterButtonStyle(filterRank === 'all')}
          >
            Tous
          </button>

          {['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII','IX'].map(
            (rank) => (
              <button
                key={rank}
                onClick={() => setFilterRank(rank)}
                style={getFilterButtonStyle(filterRank === rank)}
              >
                {rank}
              </button>
            )
          )}
        </div>

        {/* Catégorie */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '6px',
            paddingTop: '12px',
            borderTop: `1px solid ${theme.colors.border}`,
          }}
        >
          <span
            style={{
              display: 'flex',
              alignItems: 'center',
              marginRight: '5px',
              fontWeight: '600',
              color: theme.colors.textMuted,
            }}
          >
            Catégorie :
          </span>

          <button
            onClick={() => setFilterCategory('all')}
            style={getFilterButtonStyle(filterCategory === 'all')}
          >
            Tous
          </button>

          <button
            onClick={() => setFilterCategory('common')}
            style={getFilterButtonStyle(filterCategory === 'common')}
          >
            Communs
          </button>

          <button
            onClick={() => setFilterCategory('non-common')}
            style={getFilterButtonStyle(filterCategory === 'non-common')}
          >
            Non communs
          </button>
        </div>
      </div>

      {/* ========================================================= */}
      {/* PARTIE 9 - HEATMAP                                        */}
      {/* ========================================================= */}

      <div
        style={{
          marginBottom: '20px',
          padding: '16px',
          backgroundColor: theme.colors.surface,
          border: `1px solid ${theme.colors.border}`,
          borderRadius: theme.radius.md,
          boxShadow: theme.shadow.panel,
        }}
      >
        {/* Header de la heatmap */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '15px',
            marginBottom: '15px',
            flexWrap: 'wrap',
          }}
        >
          <h3
            style={{
              margin: 0,
              fontSize: '1.1rem',
              color: theme.colors.text,
              textTransform: 'uppercase',
              letterSpacing: '0.06em',
            }}
          >
            Progression par rang

            {filterType !== 'all' && (
              <span
                style={{
                  fontWeight: 'normal',
                  fontSize: '0.9rem',
                  color: theme.colors.textMuted,
                  marginLeft: '8px',
                }}
              >
                (
                {VEHICLE_TYPES.find(
                  (vt) => vt.key === filterType
                )?.type || filterType}
                )
              </span>
            )}
            {filterRank !== 'all' && (
              <span
                style={{
                  fontWeight: 'normal',
                  fontSize: '0.9rem',
                  color: theme.colors.textMuted,
                  marginLeft: '8px',
                }}
              >
                (Rang {filterRank})
              </span>
            )}
            {filterCategory !== 'all' && (
              <span
                style={{
                  fontWeight: 'normal',
                  fontSize: '0.9rem',
                  color: theme.colors.textMuted,
                  marginLeft: '8px',
                }}
              >
                ({filterCategory === 'common' ? 'Communs' : 'Non communs'})
              </span>
            )}
          </h3>
        </div>

        {/* Tableau */}
        <div
          style={{
            overflowX: 'auto',
          }}
        >
          <div
            style={{
              display: 'grid',
              gridTemplateColumns:
                'minmax(130px, 1.5fr) repeat(9, minmax(55px, 1fr))',
              gap: '4px',
              minWidth: '700px',
            }}
          >
            {/* En-tête */}
            <div
              style={{
                padding: '8px',
                fontWeight: 'bold',
                color: theme.colors.textMuted,
                textTransform: 'uppercase',
                fontSize: '0.8rem',
                letterSpacing: '0.04em',
              }}
            >
              Pays
            </div>

            {['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX'].map(
              (rank) => (
                <div
                  key={rank}
                  style={{
                    padding: '8px 4px',
                    textAlign: 'center',
                    fontWeight: 'bold',
                    color: theme.colors.textMuted,
                    fontSize: '0.8rem',
                  }}
                >
                  {rank}
                </div>
              )
            )}

            {/* Pays */}
            {COUNTRIES
              .filter(
                (country) =>
                  filterCountry === 'all' ||
                  country.name === filterCountry
              )
              .map((country) => (
                <React.Fragment key={country.name}>
                  {/* Nom du pays */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '6px 8px',
                      fontWeight: '600',
                      color: theme.colors.text,
                    }}
                  >
                    <img
                      src={country.flag}
                      alt=""
                      style={{
                        width: '28px',
                        height: 'auto',
                      }}
                    />

                    <span>{country.name}</span>
                  </div>

                  {/* Rangs */}
                  {[
                    'I',
                    'II',
                    'III',
                    'IV',
                    'V',
                    'VI',
                    'VII',
                    'VIII',
                    'IX',
                  ].map((rank) => {
                    const percentage = getRankCompletion(
                      country.name,
                      rank
                    );

                    const hasVehicles = percentage !== null;

                    return (
                      <div
                        key={`${country.name}-${rank}`}
                        title={
                          hasVehicles
                            ? `${country.name} — Rang ${rank}: ${percentage}%`
                            : `${country.name} — Rang ${rank}: aucun véhicule`
                        }
                        style={{
                          ...getHeatmapStyle(percentage),
                          minHeight: '42px',
                          borderRadius: theme.radius.sm,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontWeight: 'bold',
                          cursor: hasVehicles
                            ? 'pointer'
                            : 'default',
                          transition: 'transform 0.15s ease',
                          fontSize: '0.85rem',
                        }}
                        onClick={() => {
                          if (!hasVehicles) return;

                          setFilterCountry(country.name);
                          setFilterRank(rank);
                        }}
                        onMouseEnter={(e) => {
                          if (hasVehicles) {
                            e.currentTarget.style.transform =
                              'scale(1.05)';

                            e.currentTarget.style.boxShadow =
                              '0 4px 12px rgba(0,0,0,0.3)';
                          }
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.transform =
                            'scale(1)';

                          e.currentTarget.style.boxShadow =
                            'none';
                        }}
                      >
                        {hasVehicles
                          ? `${percentage}%`
                          : '—'}
                      </div>
                    );
                  })}
                </React.Fragment>
              ))}
          </div>
        </div>

        {/* Légende */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '12px',
            marginTop: '15px',
            fontSize: '0.8rem',
            color: theme.colors.textMuted,
          }}
        >
          {[
            ['Aucun véhicule', null],
            ['0–24%', 10],
            ['25–49%', 30],
            ['50–74%', 60],
            ['75–99%', 80],
            ['100%', 100],
          ].map(([label, value]) => (
            <div
              key={label}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '5px',
              }}
            >
              <span
                style={{
                  width: '14px',
                  height: '14px',
                  borderRadius: theme.radius.sm,
                  display: 'inline-block',
                  ...getHeatmapStyle(value),
                }}
              />

              {label}
            </div>
          ))}

          <span
            style={{
              marginLeft: 'auto',
              color: theme.colors.textMuted,
              fontSize: '0.75rem',
            }}
          >
            Cliquez sur une cellule pour filtrer
          </span>
        </div>
      </div>

      {/* ========================================================= */}
      {/* RÉSUMÉ DES NATIONS                                        */}
      {/* ========================================================= */}

      <div style={{ marginBottom: '20px' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '15px',
            flexWrap: 'wrap',
            marginBottom: '15px',
          }}
        >
          <h2
            style={{
              margin: 0,
              fontSize: '1.1rem',
              color: theme.colors.text,
              textTransform: 'uppercase',
              letterSpacing: '0.06em',
            }}
          >
            Progression par nation
            {filterType !== 'all' && (
              <span
                style={{
                  fontWeight: 'normal',
                  fontSize: '0.9rem',
                  color: theme.colors.textMuted,
                  marginLeft: '8px',
                }}
              >
                ({VEHICLE_TYPES.find(vt => vt.key === filterType)?.type || filterType})
              </span>
            )}
            {filterRank !== 'all' && (
              <span
                style={{
                  fontWeight: 'normal',
                  fontSize: '0.9rem',
                  color: theme.colors.textMuted,
                  marginLeft: '8px',
                }}
              >
                (Rang {filterRank})
              </span>
            )}
            {filterCategory !== 'all' && (
              <span
                style={{
                  fontWeight: 'normal',
                  fontSize: '0.9rem',
                  color: theme.colors.textMuted,
                  marginLeft: '8px',
                }}
              >
                ({filterCategory === 'common' ? 'Communs' : 'Non communs'})
              </span>
            )}
          </h2>

          <span
            style={{
              fontSize: '0.85rem',
              color: theme.colors.textMuted,
            }}
          >
            {COUNTRIES.filter(
              country =>
                filterCountry === 'all' ||
                country.name === filterCountry
            ).length} nations
          </span>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns:
              'repeat(auto-fit, minmax(320px, 1fr))',
            gap: '14px',
          }}
        >
          {COUNTRIES
            .filter(
              country =>
                filterCountry === 'all' ||
                country.name === filterCountry
            )
            .map((country) => {
              const isExpanded = expandedCountry === country.name;
              const countryStats = getNationCardStats(country.name);

              return (
                <div
                  key={country.name}
                  style={{
                    ...cardStyle,
                    overflow: 'hidden',
                    transition: 'box-shadow 0.2s ease',
                  }}
                >
                  {/* En-tête de la carte pays */}
                  <div
                    onClick={() =>
                      setExpandedCountry(
                        isExpanded ? null : country.name
                      )
                    }
                    style={{
                      padding: '16px 18px',
                      cursor: 'pointer',
                      backgroundColor: isExpanded
                        ? theme.colors.surfaceLight
                        : 'transparent',
                      transition: 'background-color 0.2s ease',
                    }}
                  >
                    {/* Ligne principale */}
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '12px',
                        marginBottom: '12px',
                      }}
                    >
                      <img
                        src={country.flag}
                        alt={country.name}
                        style={{
                          width: '42px',
                          height: 'auto',
                          borderRadius: theme.radius.sm,
                          flexShrink: 0,
                        }}
                      />

                      <div style={{ flex: 1 }}>
                        <div
                          style={{
                            fontSize: '1.15rem',
                            fontWeight: '700',
                            color: theme.colors.text,
                          }}
                        >
                          {country.name}
                        </div>

                        <div
                          style={{
                            fontSize: '0.9rem',
                            color: theme.colors.textMuted,
                            marginTop: '2px',
                          }}
                        >
                          {countryStats.completion}% complété
                        </div>
                      </div>

                      <div
                        style={{
                          fontSize: '1.4rem',
                          fontWeight: '700',
                          color:
                            countryStats.completion === 100
                              ? theme.colors.success
                              : theme.colors.accent,
                        }}
                      >
                        {countryStats.completion}%
                      </div>

                      <span
                        style={{
                          fontSize: '18px',
                          transform: isExpanded
                            ? 'rotate(90deg)'
                            : 'rotate(0deg)',
                          transition: 'transform 0.2s',
                          color: theme.colors.textMuted,
                        }}
                      >
                        ▶
                      </span>
                    </div>

                    {/* Barre de progression */}
                    <div
                      style={{
                        width: '100%',
                        height: '10px',
                        backgroundColor: '#2a3340',
                        borderRadius: '999px',
                        overflow: 'hidden',
                        marginBottom: '16px',
                      }}
                    >
                      <div
                        style={{
                          width: `${countryStats.completion}%`,
                          height: '100%',
                          backgroundColor:
                            countryStats.completion === 100
                              ? theme.colors.success
                              : theme.colors.accent,
                          borderRadius: '999px',
                          transition: 'width 0.3s ease',
                        }}
                      />
                    </div>

                    {/* Statistiques */}
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns:
                          'repeat(auto-fit, minmax(120px, 1fr))',
                        gap: '8px',
                      }}
                    >
                      <div
                        style={{
                          padding: '6px 10px',
                          backgroundColor: theme.colors.surfaceLight,
                          borderRadius: theme.radius.sm,
                        }}
                      >
                        <div
                          style={{
                            fontSize: '0.7rem',
                            color: theme.colors.textMuted,
                            textTransform: 'uppercase',
                            letterSpacing: '0.03em',
                          }}
                        >
                          Véhicules
                        </div>

                        <strong style={{ color: theme.colors.text }}>
                          {countryStats.ownedVehicles} /{' '}
                          {countryStats.totalVehicles}
                        </strong>
                      </div>

                      <div
                        style={{
                          padding: '6px 10px',
                          backgroundColor: theme.colors.surfaceLight,
                          borderRadius: theme.radius.sm,
                        }}
                      >
                        <div
                          style={{
                            fontSize: '0.7rem',
                            color: theme.colors.textMuted,
                            textTransform: 'uppercase',
                            letterSpacing: '0.03em',
                          }}
                        >
                          Full mods
                        </div>

                        <strong style={{ color: theme.colors.text }}>
                          {countryStats.modsComplete}
                        </strong>
                      </div>

                      <div
                        style={{
                          padding: '6px 10px',
                          backgroundColor: theme.colors.surfaceLight,
                          borderRadius: theme.radius.sm,
                        }}
                      >
                        <div
                          style={{
                            fontSize: '0.7rem',
                            color: theme.colors.textMuted,
                            textTransform: 'uppercase',
                            letterSpacing: '0.03em',
                          }}
                        >
                          Experts
                        </div>

                        <strong style={{ color: theme.colors.text }}>
                          {countryStats.expertCrew}
                        </strong>
                      </div>

                      <div
                        style={{
                          padding: '6px 10px',
                          backgroundColor: theme.colors.surfaceLight,
                          borderRadius: theme.radius.sm,
                        }}
                      >
                        <div
                          style={{
                            fontSize: '0.7rem',
                            color: theme.colors.textMuted,
                            textTransform: 'uppercase',
                            letterSpacing: '0.03em',
                          }}
                        >
                          SL
                        </div>

                        <strong
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            color: theme.colors.text,
                          }}
                        >
                          {countryStats.sl.toLocaleString()}
                          <SlIcon size="0.8em" />
                        </strong>
                      </div>

                      <div
                        style={{
                          padding: '6px 10px',
                          backgroundColor: theme.colors.surfaceLight,
                          borderRadius: theme.radius.sm,
                        }}
                      >
                        <div
                          style={{
                            fontSize: '0.7rem',
                            color: theme.colors.textMuted,
                            textTransform: 'uppercase',
                            letterSpacing: '0.03em',
                          }}
                        >
                          RP
                        </div>

                        <strong
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            color: theme.colors.text,
                          }}
                        >
                          {countryStats.rp.toLocaleString()}
                          <RpIcon size="0.8em" />
                        </strong>
                      </div>
                    </div>

                    {/* Bouton / indication */}
                    <div
                      style={{
                        marginTop: '14px',
                        fontSize: '0.85rem',
                        fontWeight: '600',
                        color: theme.colors.accent,
                      }}
                    >
                      {isExpanded
                        ? 'Masquer les détails ↑'
                        : 'Voir les détails →'}
                    </div>
                  </div>

                  {/* Détails existants (types et rangs) - AVEC FILTRES */}
                  {isExpanded && (
                    <div
                      style={{
                        padding: '10px 15px 15px 15px',
                        backgroundColor: theme.colors.surface,
                        borderTop: `1px solid ${theme.colors.border}`,
                      }}
                    >
                      {getAvailableTypes(country.name)
                        .filter(
                          vt =>
                            filterType === 'all' ||
                            vt.key === filterType
                        )
                        .map((vt) => {
                          const typeTotals =
                            getTotalsForCountryAndType(
                              country.name,
                              vt.key
                            );

                          const typeExpanded =
                            expandedType ===
                            `${country.name}_${vt.key}`;

                          return (
                            <div
                              key={vt.key}
                              style={{ marginBottom: '5px' }}
                            >
                              <div
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  padding: '8px 10px',
                                  backgroundColor: typeExpanded
                                    ? theme.colors.surfaceLight
                                    : 'transparent',
                                  cursor: 'pointer',
                                  borderRadius: theme.radius.sm,
                                  color: theme.colors.text,
                                }}
                                onClick={() =>
                                  setExpandedType(
                                    typeExpanded
                                      ? null
                                      : `${country.name}_${vt.key}`
                                  )
                                }
                              >
                                <img
                                  src={vt.icon}
                                  alt={vt.type}
                                  style={{
                                    width: '20px',
                                    height: '20px',
                                    marginRight: '6px',
                                  }}
                                />

                                <span style={{ flex: 1 }}>
                                  {vt.type}
                                </span>

                                <span
                                  style={{
                                    marginRight: '15px',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                  }}
                                >
                                  {typeTotals.sl.toLocaleString()}
                                  <SlIcon />
                                </span>

                                <span
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                  }}
                                >
                                  {typeTotals.rp.toLocaleString()}
                                  <RpIcon />
                                </span>
                              </div>

                              {typeExpanded && (
                                <div
                                  style={{
                                    padding: '6px 10px',
                                    backgroundColor: '#1a222c',
                                    borderRadius: theme.radius.sm,
                                  }}
                                >
                                  {progressTree[
                                    `${country.name}_${vt.key}`
                                  ]?.ranks
                                    ?.filter(
                                      rank =>
                                        filterRank === 'all' ||
                                        String(rank.name) === String(filterRank)
                                    )
                                    .map((rank) => {
                                      const rankKey = `${country.name}_${vt.key}_${rank.name}`;
                                      const isRankExpanded =
                                        expandedRank === rankKey;

                                      const rankTotals =
                                        getTotalsForRank(
                                          country.name,
                                          vt.key,
                                          rank
                                        );

                                      const rankStats =
                                        getRankStats(
                                          country.name,
                                          vt.key,
                                          rank
                                        );

                                      const totalVehicles =
                                        rankStats
                                          ? rankStats.total
                                          : 0;

                                      const commonPercent =
                                        rankStats &&
                                        rankStats.commonTotal > 0
                                          ? Math.round(
                                              (rankStats.commonOwned /
                                                rankStats.commonTotal) *
                                                100
                                            )
                                          : 0;

                                      const specialPercent =
                                        rankStats &&
                                        rankStats.specialTotal > 0
                                          ? Math.round(
                                              (rankStats.specialOwned /
                                                rankStats.specialTotal) *
                                                100
                                            )
                                          : 0;

                                      const talismanPercent =
                                        totalVehicles > 0
                                          ? Math.round(
                                              (rankStats.talismanCount /
                                                totalVehicles) *
                                                100
                                            )
                                          : 0;

                                      const basePercent =
                                        totalVehicles > 0
                                          ? Math.round(
                                              (rankStats.baseCrew /
                                                totalVehicles) *
                                                100
                                            )
                                          : 0;

                                      const expertPercent =
                                        totalVehicles > 0
                                          ? Math.round(
                                              (rankStats.expertCrew /
                                                totalVehicles) *
                                                100
                                            )
                                          : 0;

                                      const acePercent =
                                        totalVehicles > 0
                                          ? Math.round(
                                              (rankStats.aceCrew /
                                                totalVehicles) *
                                                100
                                            )
                                          : 0;

                                      const modsPercent =
                                        totalVehicles > 0
                                          ? Math.round(
                                              (rankStats.modsComplete /
                                                totalVehicles) *
                                                100
                                            )
                                          : 0;

                                      return (
                                        <div
                                          key={rankKey}
                                          style={{
                                            marginBottom: '4px',
                                          }}
                                        >
                                          {/* En-tête du rang */}
                                          <div
                                            style={{
                                              display: 'flex',
                                              alignItems: 'center',
                                              padding: '6px 8px',
                                              backgroundColor: isRankExpanded
                                                ? '#2a3340'
                                                : 'transparent',
                                              cursor: 'pointer',
                                              borderRadius: theme.radius.sm,
                                              color: theme.colors.text,
                                            }}
                                            onClick={() =>
                                              setExpandedRank(
                                                isRankExpanded
                                                  ? null
                                                  : rankKey
                                              )
                                            }
                                          >
                                            <span
                                              style={{
                                                fontWeight: 'bold',
                                                flex: 1,
                                              }}
                                            >
                                              Rank {rank.name}
                                            </span>

                                            <span
                                              style={{
                                                marginRight: '15px',
                                                display: 'inline-flex',
                                                alignItems: 'center',
                                              }}
                                            >
                                              {rankTotals.sl.toLocaleString()}
                                              <SlIcon />
                                            </span>

                                            <span
                                              style={{
                                                display: 'inline-flex',
                                                alignItems: 'center',
                                              }}
                                            >
                                              {rankTotals.rp.toLocaleString()}
                                              <RpIcon />
                                            </span>

                                            <span
                                              style={{
                                                transform: isRankExpanded
                                                  ? 'rotate(90deg)'
                                                  : 'rotate(0deg)',
                                                transition:
                                                  'transform 0.2s',
                                                marginLeft: '8px',
                                                color: theme.colors.textMuted,
                                              }}
                                            >
                                              ▶
                                            </span>
                                          </div>

                                          {/* Contenu détaillé */}
                                          {isRankExpanded && (
                                            <div
                                              style={{
                                                padding: '6px 8px',
                                                backgroundColor: '#1a222c',
                                                borderRadius: theme.radius.sm,
                                                marginTop: '4px',
                                              }}
                                            >
                                              {/* Commun */}
                                              <div
                                                style={{
                                                  display: 'flex',
                                                  alignItems: 'center',
                                                  marginBottom: '3px',
                                                }}
                                              >
                                                <span
                                                  style={{
                                                    width: '100px',
                                                    fontSize: '0.8em',
                                                    color: theme.colors.textMuted,
                                                  }}
                                                >
                                                  Commun
                                                </span>

                                                <div
                                                  style={{
                                                    flex: 1,
                                                    backgroundColor: '#2a3340',
                                                    height: '8px',
                                                    borderRadius: '999px',
                                                    overflow: 'hidden',
                                                  }}
                                                >
                                                  <div
                                                    style={{
                                                      width: `${commonPercent}%`,
                                                      backgroundColor:
                                                        theme.colors.success,
                                                      height: '100%',
                                                    }}
                                                  />
                                                </div>

                                                <span
                                                  style={{
                                                    marginLeft: '8px',
                                                    fontSize: '0.8em',
                                                    minWidth: '60px',
                                                    textAlign: 'right',
                                                    color: theme.colors.text,
                                                  }}
                                                >
                                                  {rankStats?.commonOwned}/
                                                  {rankStats?.commonTotal}
                                                </span>
                                              </div>

                                              {/* Événement */}
                                              <div
                                                style={{
                                                  display: 'flex',
                                                  alignItems: 'center',
                                                  marginBottom: '3px',
                                                }}
                                              >
                                                <span
                                                  style={{
                                                    width: '100px',
                                                    fontSize: '0.8em',
                                                    color: theme.colors.textMuted,
                                                  }}
                                                >
                                                  Événement
                                                </span>

                                                <div
                                                  style={{
                                                    flex: 1,
                                                    backgroundColor: '#2a3340',
                                                    height: '8px',
                                                    borderRadius: '999px',
                                                    overflow: 'hidden',
                                                  }}
                                                >
                                                  <div
                                                    style={{
                                                      width: `${specialPercent}%`,
                                                      backgroundColor:
                                                        '#ff9800',
                                                      height: '100%',
                                                    }}
                                                  />
                                                </div>

                                                <span
                                                  style={{
                                                    marginLeft: '8px',
                                                    fontSize: '0.8em',
                                                    minWidth: '60px',
                                                    textAlign: 'right',
                                                    color: theme.colors.text,
                                                  }}
                                                >
                                                  {rankStats?.specialOwned}/
                                                  {rankStats?.specialTotal}
                                                </span>
                                              </div>

                                              {/* Talisman */}
                                              <div
                                                style={{
                                                  display: 'flex',
                                                  alignItems: 'center',
                                                  marginBottom: '3px',
                                                }}
                                              >
                                                <span
                                                  style={{
                                                    width: '100px',
                                                    fontSize: '0.8em',
                                                    color: theme.colors.textMuted,
                                                  }}
                                                >
                                                  Talisman
                                                </span>

                                                <div
                                                  style={{
                                                    flex: 1,
                                                    backgroundColor: '#2a3340',
                                                    height: '8px',
                                                    borderRadius: '999px',
                                                    overflow: 'hidden',
                                                  }}
                                                >
                                                  <div
                                                    style={{
                                                      width: `${talismanPercent}%`,
                                                      backgroundColor:
                                                        '#9c27b0',
                                                      height: '100%',
                                                    }}
                                                  />
                                                </div>

                                                <span
                                                  style={{
                                                    marginLeft: '8px',
                                                    fontSize: '0.8em',
                                                    minWidth: '60px',
                                                    textAlign: 'right',
                                                    color: theme.colors.text,
                                                  }}
                                                >
                                                  {rankStats?.talismanCount}/
                                                  {totalVehicles}
                                                </span>

                                                <span
                                                  style={{
                                                    marginLeft: '8px',
                                                    fontSize: '0.8em',
                                                    color: theme.colors.accent,
                                                    display: 'inline-flex',
                                                    alignItems: 'center',
                                                  }}
                                                >
                                                  {rankStats?.totalGeSpent.toLocaleString()}
                                                  <GeIcon />
                                                </span>
                                              </div>

                                              {/* Équipage base */}
                                              <div
                                                style={{
                                                  display: 'flex',
                                                  alignItems: 'center',
                                                  marginBottom: '3px',
                                                }}
                                              >
                                                <span
                                                  style={{
                                                    width: '100px',
                                                    fontSize: '0.8em',
                                                    color: theme.colors.textMuted,
                                                  }}
                                                >
                                                  Équipage base
                                                </span>

                                                <div
                                                  style={{
                                                    flex: 1,
                                                    backgroundColor: '#2a3340',
                                                    height: '8px',
                                                    borderRadius: '999px',
                                                    overflow: 'hidden',
                                                  }}
                                                >
                                                  <div
                                                    style={{
                                                      width: `${basePercent}%`,
                                                      backgroundColor:
                                                        '#4caf50',
                                                      height: '100%',
                                                    }}
                                                  />
                                                </div>

                                                <span
                                                  style={{
                                                    marginLeft: '8px',
                                                    fontSize: '0.8em',
                                                    minWidth: '60px',
                                                    textAlign: 'right',
                                                    color: theme.colors.text,
                                                  }}
                                                >
                                                  {rankStats?.baseCrew}/
                                                  {totalVehicles}
                                                </span>
                                              </div>

                                              {/* Équipage expert */}
                                              <div
                                                style={{
                                                  display: 'flex',
                                                  alignItems: 'center',
                                                  marginBottom: '3px',
                                                }}
                                              >
                                                <span
                                                  style={{
                                                    width: '100px',
                                                    fontSize: '0.8em',
                                                    color: theme.colors.textMuted,
                                                  }}
                                                >
                                                  Équipage expert
                                                </span>

                                                <div
                                                  style={{
                                                    flex: 1,
                                                    backgroundColor: '#2a3340',
                                                    height: '8px',
                                                    borderRadius: '999px',
                                                    overflow: 'hidden',
                                                  }}
                                                >
                                                  <div
                                                    style={{
                                                      width: `${expertPercent}%`,
                                                      backgroundColor:
                                                        '#ff9800',
                                                      height: '100%',
                                                    }}
                                                  />
                                                </div>

                                                <span
                                                  style={{
                                                    marginLeft: '8px',
                                                    fontSize: '0.8em',
                                                    minWidth: '60px',
                                                    textAlign: 'right',
                                                    color: theme.colors.text,
                                                  }}
                                                >
                                                  {rankStats?.expertCrew}/
                                                  {totalVehicles}
                                                </span>
                                              </div>

                                              {/* Équipage as */}
                                              <div
                                                style={{
                                                  display: 'flex',
                                                  alignItems: 'center',
                                                  marginBottom: '3px',
                                                }}
                                              >
                                                <span
                                                  style={{
                                                    width: '100px',
                                                    fontSize: '0.8em',
                                                    color: theme.colors.textMuted,
                                                  }}
                                                >
                                                  Équipage as
                                                </span>

                                                <div
                                                  style={{
                                                    flex: 1,
                                                    backgroundColor: '#2a3340',
                                                    height: '8px',
                                                    borderRadius: '999px',
                                                    overflow: 'hidden',
                                                  }}
                                                >
                                                  <div
                                                    style={{
                                                      width: `${acePercent}%`,
                                                      backgroundColor:
                                                        theme.colors.danger,
                                                      height: '100%',
                                                    }}
                                                  />
                                                </div>

                                                <span
                                                  style={{
                                                    marginLeft: '8px',
                                                    fontSize: '0.8em',
                                                    minWidth: '60px',
                                                    textAlign: 'right',
                                                    color: theme.colors.text,
                                                  }}
                                                >
                                                  {rankStats?.aceCrew}/
                                                  {totalVehicles}
                                                </span>
                                              </div>

                                              {/* Modifications complètes */}
                                              <div
                                                style={{
                                                  display: 'flex',
                                                  alignItems: 'center',
                                                }}
                                              >
                                                <span
                                                  style={{
                                                    width: '100px',
                                                    fontSize: '0.8em',
                                                    color: theme.colors.textMuted,
                                                  }}
                                                >
                                                  Modifs complètes
                                                </span>

                                                <div
                                                  style={{
                                                    flex: 1,
                                                    backgroundColor: '#2a3340',
                                                    height: '8px',
                                                    borderRadius: '999px',
                                                    overflow: 'hidden',
                                                  }}
                                                >
                                                  <div
                                                    style={{
                                                      width: `${modsPercent}%`,
                                                      backgroundColor:
                                                        theme.colors.accent,
                                                      height: '100%',
                                                    }}
                                                  />
                                                </div>

                                                <span
                                                  style={{
                                                    marginLeft: '8px',
                                                    fontSize: '0.8em',
                                                    minWidth: '60px',
                                                    textAlign: 'right',
                                                    color: theme.colors.text,
                                                  }}
                                                >
                                                  {rankStats?.modsComplete}/
                                                  {totalVehicles}
                                                </span>
                                              </div>
                                            </div>
                                          )}
                                        </div>
                                      );
                                    })}
                                </div>
                              )}
                            </div>
                          );
                        })}
                    </div>
                  )}
                </div>
              );
            })}
        </div>
      </div>
    </div>
  );
};

export default Stat;