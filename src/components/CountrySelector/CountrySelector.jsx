// CountrySelector.jsx

import React, { useEffect, useState } from 'react';
import ProgressTree from '../ProgressTree/ProgressTree';
import { progressTree } from '../../data/progressTree';

const asset = (path) => `${process.env.PUBLIC_URL}${path}`;

const OPEN_VEHICLE_KEY = 'wt-progress-tracker-open-vehicle';
const STORAGE_KEY = 'wt-progress-tracker-progress';
const RESEARCHING_SESSION_KEY = 'wt-progress-tracker-researching';

const countries = [
  { name: "USA", flag: asset("/assets/img/flag/country_usa.svg") },
  { name: "Germany", flag: asset("/assets/img/flag/country_germany.svg") },
  { name: "USSR", flag: asset("/assets/img/flag/country_ussr.svg") },
  { name: "Great Britain", flag: asset("/assets/img/flag/country_britain.svg") },
  { name: "Japan", flag: asset("/assets/img/flag/country_japan.svg") },
  { name: "China", flag: asset("/assets/img/flag/country_china.svg") },
  { name: "Italy", flag: asset("/assets/img/flag/country_italy.svg") },
  { name: "France", flag: asset("/assets/img/flag/country_france.svg") },
  { name: "Sweden", flag: asset("/assets/img/flag/country_sweden.svg") },
  { name: "Israel", flag: asset("/assets/img/flag/country_israel.svg") }
];

const allVehicleTypes = [
  { type: "Avion", icon: asset("/assets/img/icons/avion_icon.svg") },
  { type: "Helico", icon: asset("/assets/img/icons/helico_icon.svg") },
  { type: "Tank", icon: asset("/assets/img/icons/tank_icon.svg") },
  { type: "Bateau", icon: asset("/assets/img/icons/bateau_icon.svg") },
  { type: "Cotier", icon: asset("/assets/img/icons/cotier_icon.svg") }
];

const getAlertsData = () => {
  let savedProgress = {};
  let savedResearching = {};

  try {
    savedProgress =
      JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
  } catch (error) {
    console.warn('Erreur de lecture de la progression', error);
  }

  try {
    savedResearching =
      JSON.parse(sessionStorage.getItem(RESEARCHING_SESSION_KEY)) || {};
  } catch (error) {
    console.warn('Erreur de lecture des recherches en cours', error);
  }

  const missingCrewGrouped = {};
  const missingResearchGrouped = {};

  Object.entries(progressTree).forEach(([treeKey, treeData]) => {
    if (!treeData?.ranks) return;

    const separatorIndex = treeKey.indexOf('_');

    const country = treeKey.substring(0, separatorIndex);
    const type = treeKey.substring(separatorIndex + 1);

    const selectedResearchId = savedResearching[treeKey] || null;
    let unpurchasedResearchableCount = 0;
    let hasActiveResearch = false;

    treeData.ranks.forEach((rank) => {
      Object.values(rank.vehicles || {}).forEach((vehicle) => {
        if (!vehicle) return;

        // Les véhicules avec enfants sont remplacés par leurs enfants
        const vehicles = vehicle.children?.length
          ? vehicle.children
          : [vehicle];

        vehicles.forEach((v) => {
          if (!v?.id) return;

          const progress = savedProgress[v.id] || {};

          const isPurchased =
            progress.purchased ?? v.purchased ?? false;

          const crewLevel =
            Number(progress.crewPurchased ?? v.crewPurchased) || 0;

          const rpCost = Number(v.rp_cost) || 0;
          const rpResearched =
            Number(progress.rpResearched ?? progress.rp_researched ?? v.rpResearched) || 0;
          const rpComplete = rpCost > 0 && rpResearched >= rpCost;
          const isResearchable = !v.premium && !v.event && rpCost > 0;
          const isSelectedForResearch = selectedResearchId === v.id;

          if (isResearchable && !isPurchased && !rpComplete) {
            unpurchasedResearchableCount++;
            if (isSelectedForResearch || rpResearched > 0) {
              hasActiveResearch = true;
            }
          }

          const hasModifications =
            (progress.researchedMods || []).length > 0 ||
            Object.values(progress.modRpValues || {}).some(
              (value) => Number(value) > 0
            );

          if (!isPurchased || crewLevel >= 1 || !hasModifications) {
            return;
          }

          if (!missingCrewGrouped[country]) missingCrewGrouped[country] = {};
          if (!missingCrewGrouped[country][type]) missingCrewGrouped[country][type] = [];

          missingCrewGrouped[country][type].push(v.name);
        });
      });
    });

    if (unpurchasedResearchableCount > 0 && !hasActiveResearch) {
      if (!missingResearchGrouped[country]) missingResearchGrouped[country] = [];
      missingResearchGrouped[country].push(type);
    }
  });

  return {
    missingCrew: missingCrewGrouped,
    missingResearch: missingResearchGrouped,
  };
};

const CountryVehicleSelector = () => {
  const [selectedCountry, setSelectedCountry] = useState(null);
  const [selectedVehicle, setSelectedVehicle] = useState(null);
  const [isValidated, setIsValidated] = useState(false);

  const [initialVehicleId, setInitialVehicleId] = useState(null);

  // Fenêtre d'alertes (équipages manquants + techtrees sans recherche en cours)
  const [crewAlert, setCrewAlert] = useState(false);
  const [vehiclesMissingCrew, setVehiclesMissingCrew] = useState({});
  const [treesMissingResearch, setTreesMissingResearch] = useState({});

  // Vérifie si la page /tracking nous a demandé
  // d'ouvrir un véhicule précis.
  useEffect(() => {
    try {
      const savedTarget = sessionStorage.getItem(OPEN_VEHICLE_KEY);

      if (!savedTarget) return;

      const target = JSON.parse(savedTarget);

      if (!target?.country || !target?.type || !target?.vehicleId) {
        sessionStorage.removeItem(OPEN_VEHICLE_KEY);
        return;
      }

      const country = countries.find(
        (c) => c.name === target.country
      );

      const vehicle = allVehicleTypes.find(
        (v) => v.type === target.type
      );

      if (country && vehicle) {
        setSelectedCountry(country);
        setSelectedVehicle(vehicle);
        setInitialVehicleId(target.vehicleId);
        setIsValidated(true);
      }

      sessionStorage.removeItem(OPEN_VEHICLE_KEY);

    } catch (error) {
      console.warn(
        'Impossible de récupérer le véhicule à ouvrir :',
        error
      );

      sessionStorage.removeItem(OPEN_VEHICLE_KEY);
    }
  }, []);

  // Actualise la liste des véhicules et techtrees concernés
  const updateCrewAlert = () => {
    const { missingCrew, missingResearch } = getAlertsData();
    setVehiclesMissingCrew(missingCrew);
    setTreesMissingResearch(missingResearch);

    const crewCount = Object.values(missingCrew).reduce(
      (total, types) =>
        total +
        Object.values(types).reduce(
          (sum, names) => sum + names.length,
          0
        ),
      0
    );

    const researchCount = Object.values(missingResearch).reduce(
      (total, types) => total + types.length,
      0
    );

    if (crewCount + researchCount === 0) setCrewAlert(false);
  };

  useEffect(() => {
    updateCrewAlert();

    // Écoute les modifications de progression
    window.addEventListener(
      'wt-progress-tracker-updated',
      updateCrewAlert
    );

    // Écoute les changements de stockage provenant d'un autre onglet
    window.addEventListener('storage', updateCrewAlert);

    return () => {
      window.removeEventListener(
        'wt-progress-tracker-updated',
        updateCrewAlert
      );

      window.removeEventListener('storage', updateCrewAlert);
    };
  }, []);

  const handleCountrySelect = (country) => {
    setSelectedCountry(country);
    setSelectedVehicle(null);
    setInitialVehicleId(null);
  };

  const handleVehicleSelect = (vehicle) => {
    setSelectedVehicle(vehicle);
    setInitialVehicleId(null);
  };

  const handleValidate = () => {
    if (selectedCountry && selectedVehicle) {
      setIsValidated(true);
    }
  };

  const handleNewSelection = () => {
    setIsValidated(false);
    setSelectedCountry(null);
    setSelectedVehicle(null);
    setInitialVehicleId(null);
    updateCrewAlert();
  };

  const openTreeFromAlert = (countryName, typeName) => {
    const countryObj = countries.find((c) => c.name === countryName);
    const vehicleObj = allVehicleTypes.find((v) => v.type === typeName);
    if (!countryObj || !vehicleObj) return;

    setSelectedCountry(countryObj);
    setSelectedVehicle(vehicleObj);
    setInitialVehicleId(null);
    setIsValidated(true);
    setCrewAlert(false);
  };

  const availableTypes = selectedCountry
    ? allVehicleTypes.filter(
        (v) => progressTree[
          `${selectedCountry.name}_${v.type}`
        ]
      )
    : [];

  // Nombre total de véhicules avec équipage manquant
  const missingCrewCount = Object.values(
    vehiclesMissingCrew
  ).reduce(
    (total, types) =>
      total +
      Object.values(types).reduce(
        (sum, names) => sum + names.length,
        0
      ),
    0
  );

  // Nombre total de techtrees sans recherche en cours
  const missingResearchCount = Object.values(
    treesMissingResearch
  ).reduce(
    (total, types) => total + types.length,
    0
  );

  const totalAlertCount = missingCrewCount + missingResearchCount;

  // Fenêtre d'alerte commune aux deux affichages
  const renderCrewAlert = () => (
    totalAlertCount > 0 && (
      <div
        style={{
          position: 'fixed',
          right: '20px',
          bottom: '20px',
          zIndex: 1000,
        }}
      >
        <button
          onClick={() => {
            updateCrewAlert();
            setCrewAlert((prev) => !prev);
          }}
          style={{
            padding: '12px 18px',
            borderRadius: '10px',
            border: 'none',
            background: '#d97706',
            color: 'white',
            fontWeight: 'bold',
            cursor: 'pointer',
            boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
          }}
        >
          Alertes ({totalAlertCount})
        </button>

        {crewAlert && (
          <div
            style={{
              position: 'absolute',
              bottom: '60px',
              right: 0,
              width: '300px',
              maxHeight: '400px',
              overflowY: 'auto',
              padding: '15px',
              background: '#222',
              color: 'white',
              borderRadius: '10px',
              boxShadow: '0 4px 15px rgba(0,0,0,0.5)',
            }}
          >
            {missingCrewCount > 0 && (
              <div style={{ marginBottom: missingResearchCount > 0 ? '16px' : 0 }}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: '10px',
                  }}
                >
                  <h3 style={{ margin: 0, fontSize: '1.1em' }}>
                    Équipages de base manquants
                  </h3>

                  <button
                    onClick={() => setCrewAlert(false)}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: 'white',
                      fontSize: '1.3em',
                      cursor: 'pointer',
                    }}
                  >
                    ×
                  </button>
                </div>

                {Object.entries(vehiclesMissingCrew).map(
                  ([country, types]) => (
                    <div key={country} style={{ marginBottom: '12px' }}>
                      <h4
                        style={{
                          margin: '10px 0 5px',
                          color: '#fbbf24',
                        }}
                      >
                        {country}
                      </h4>

                      {Object.entries(types).map(([type, vehicles]) => (
                        <div
                          key={type}
                          style={{ marginLeft: '10px', marginBottom: '6px' }}
                        >
                          <strong>{type}</strong>

                          <ul style={{ marginTop: '4px', paddingLeft: '20px' }}>
                            {vehicles.map((name, index) => (
                              <li key={`${name}-${index}`}>{name}</li>
                            ))}
                          </ul>
                        </div>
                      ))}
                    </div>
                  )
                )}
              </div>
            )}

            {missingResearchCount > 0 && (
              <div
                style={{
                  borderTop: missingCrewCount > 0 ? '1px solid #444' : 'none',
                  paddingTop: missingCrewCount > 0 ? '12px' : 0,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: '10px',
                  }}
                >
                  <h3 style={{ margin: 0, fontSize: '1.1em' }}>
                    Aucune recherche en cours
                  </h3>

                  {missingCrewCount === 0 && (
                    <button
                      onClick={() => setCrewAlert(false)}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: 'white',
                        fontSize: '1.3em',
                        cursor: 'pointer',
                      }}
                    >
                      ×
                    </button>
                  )}
                </div>

                {Object.entries(treesMissingResearch).map(
                  ([country, types]) => (
                    <div key={country} style={{ marginBottom: '10px' }}>
                      <h4
                        style={{
                          margin: '8px 0 5px',
                          color: '#fbbf24',
                        }}
                      >
                        {country}
                      </h4>

                      <div
                        style={{
                          display: 'flex',
                          flexWrap: 'wrap',
                          gap: '6px',
                          marginLeft: '10px',
                        }}
                      >
                        {types.map((type) => (
                          <button
                            key={`${country}_${type}`}
                            type="button"
                            onClick={() => openTreeFromAlert(country, type)}
                            style={{
                              padding: '3px 8px',
                              borderRadius: '6px',
                              border: '1px solid #d97706',
                              background: '#333',
                              color: 'white',
                              cursor: 'pointer',
                              fontSize: '0.85em',
                            }}
                          >
                            {type}
                          </button>
                        ))}
                      </div>
                    </div>
                  )
                )}
              </div>
            )}
          </div>
        )}
      </div>
    )
  );

  if (isValidated) {
    return (
      <div className="validated-container">
        <ProgressTree
          country={selectedCountry}
          vehicle={selectedVehicle}
          initialVehicleId={initialVehicleId}
        />

        {/* Bouton sticky en bas à gauche */}
        <div
          style={{
            position: 'sticky',
            bottom: '20px',
            display: 'flex',
            justifyContent: 'flex-start',
            pointerEvents: 'none',
            marginTop: '20px',
            zIndex: 100,
          }}
        >
          <button
            className="new-selection-button"
            onClick={handleNewSelection}
            style={{
              pointerEvents: 'auto',
              padding: '10px 20px',
              backgroundColor: '#2196f3',
              color: 'white',
              border: 'none',
              borderRadius: '30px',
              fontSize: '1em',
              fontWeight: 'bold',
              boxShadow: '0 4px 12px rgba(0,0,0,0.2)',
              cursor: 'pointer',
              marginLeft: '20px',
            }}
          >
            ← Nouvelle sélection
          </button>
        </div>

        {renderCrewAlert()}
      </div>
    );
  }

  return (
    <div className="selector-container">

      <div className="section">
        <div className="countries-grid">
          {countries.map((country, index) => (
            <button
              key={index}
              className={`country-button ${
                selectedCountry?.name === country.name
                  ? 'selected'
                  : ''
              }`}
              onClick={() => handleCountrySelect(country)}
            >
              <img
                src={country.flag}
                alt={country.name}
                className="country-flag"
              />

              <span>{country.name}</span>
            </button>
          ))}
        </div>
      </div>

      {selectedCountry && (
        <div className="section">
          <div className="vehicles-grid">
            {availableTypes.map((vehicle, index) => (
              <button
                key={index}
                className={`vehicle-button ${
                  selectedVehicle?.type === vehicle.type
                    ? 'selected'
                    : ''
                }`}
                onClick={() => handleVehicleSelect(vehicle)}
              >
                <img
                  src={vehicle.icon}
                  alt={vehicle.type}
                  className="vehicle-icon"
                  style={{
                    width: '30px',
                    height: '30px',
                    objectFit: 'contain'
                  }}
                />

                <span>{vehicle.type}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {selectedCountry && selectedVehicle && (
        <div className="validation-section">
          <button
            className="validate-button"
            onClick={handleValidate}
          >
            ✅ Voir l'arbre de progression
          </button>
        </div>
      )}

      {renderCrewAlert()}

    </div>
  );
};

export default CountryVehicleSelector;