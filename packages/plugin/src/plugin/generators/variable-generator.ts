/**
 * DesignForge AI — Variable Generator
 *
 * Creates Figma variables from extracted design tokens:
 * - Color variables (semantic palette)
 * - Number variables (spacing scale)
 * - Number variables (radius scale)
 */

import { hexToFigmaRGB } from "../utils/color-utils";

interface ColorToken {
  name: string;
  value: string;
  category: string;
  opacity?: number;
}

export interface GeneratedVariableMaps {
  totalCreated: number;
  colorVariables: Map<string, Variable>; // keyed by color token name
  colorVariablesByHex: Map<string, Variable>; // keyed by uppercase hex
  spacingVariables: Map<number, Variable>; // keyed by numeric value
  radiusVariables: Map<number, Variable>; // keyed by numeric value
}

export interface GenerateVariablesOptions {
  spacingNames?: Map<number, string>;
  radiusNames?: Map<number, string>;
}

async function getOrCreateCollection(
  existingCollections: VariableCollection[],
  collectionName: string,
  debugMode?: boolean
): Promise<VariableCollection> {
  const found = existingCollections.find((c) => c.name === collectionName);
  if (found) return found;

  try {
    const col = figma.variables.createVariableCollection(collectionName);
    const defaultModeId = col.modes[0]!.modeId;
    col.renameMode(defaultModeId, "Default");
    if (debugMode) {
      console.log(`Creating Variable Collection "${collectionName}"... ✓`);
    }
    return col;
  } catch (err) {
    console.error(`Failed to create variable collection "${collectionName}": ${err}`);
    if (debugMode) {
      console.log(
        `Creating Variable Collection "${collectionName}"... ❌\nReason: ${err instanceof Error ? err.message : String(err)}`
      );
    }
    throw err;
  }
}

/**
 * Generate or update Figma variables from design tokens and return lookup maps for binding.
 */
export async function generateAndCollectVariables(
  colorTokens: ColorToken[],
  spacingScale: number[],
  radiusScale: number[],
  debugMode?: boolean,
  options?: GenerateVariablesOptions
): Promise<GeneratedVariableMaps> {
  const result: GeneratedVariableMaps = {
    totalCreated: 0,
    colorVariables: new Map(),
    colorVariablesByHex: new Map(),
    spacingVariables: new Map(),
    radiusVariables: new Map(),
  };

  try {
    const existingCollections = await figma.variables.getLocalVariableCollectionsAsync();
    const existingVars = await figma.variables.getLocalVariablesAsync();
    const varByCollectionAndName = new Map<string, Variable>();
    for (const v of existingVars) {
      varByCollectionAndName.set(`${v.variableCollectionId}::${v.name}`, v);
    }

    const upsert = (
      collection: VariableCollection,
      varName: string,
      type: VariableResolvedDataType,
      val: VariableValue
    ): Variable => {
      const key = `${collection.id}::${varName}`;
      const existing = varByCollectionAndName.get(key);
      const modeId = collection.modes[0]!.modeId;
      if (existing) {
        existing.setValueForMode(modeId, val);
        return existing;
      }
      const created = figma.variables.createVariable(varName, collection, type);
      created.setValueForMode(modeId, val);
      varByCollectionAndName.set(key, created);
      result.totalCreated++;
      return created;
    };

    // ─── Color Variables ──────────────────────────────────────
    if (colorTokens.length > 0) {
      const colorCollection = await getOrCreateCollection(
        existingCollections,
        "DesignForge Colors",
        debugMode
      );

      for (const token of colorTokens) {
        const varName = `color/${token.category}/${token.name}`;
        try {
          const rgb = hexToFigmaRGB(token.value);
          const variable = upsert(colorCollection, varName, "COLOR", {
            r: rgb.r,
            g: rgb.g,
            b: rgb.b,
            a: token.opacity ?? 1,
          });
          result.colorVariables.set(token.name, variable);
          result.colorVariablesByHex.set(token.value.toUpperCase(), variable);
          if (debugMode) {
            console.log(`Synced Color Variable "${varName}"... ✓`);
          }
        } catch (err) {
          console.error(`Failed to create color variable "${token.name}": ${err}`);
        }
      }
    }

    // ─── Spacing Variables ────────────────────────────────────
    if (spacingScale.length > 0) {
      const spacingCollection = await getOrCreateCollection(
        existingCollections,
        "DesignForge Spacing",
        debugMode
      );

      for (const value of spacingScale) {
        const customName = options?.spacingNames?.get(value);
        const varName = customName ? `spacing/${customName}` : `spacing/${value}`;
        try {
          const variable = upsert(spacingCollection, varName, "FLOAT", value);
          result.spacingVariables.set(value, variable);
          if (debugMode) {
            console.log(`Synced Spacing Variable "${varName}"... ✓`);
          }
        } catch (err) {
          console.error(`Failed to create spacing variable ${value}: ${err}`);
        }
      }
    }

    // ─── Radius Variables ─────────────────────────────────────
    if (radiusScale.length > 0) {
      const radiusCollection = await getOrCreateCollection(
        existingCollections,
        "DesignForge Radius",
        debugMode
      );

      for (const value of radiusScale) {
        const customName = options?.radiusNames?.get(value);
        const name = customName
          ? `radius/${customName}`
          : value === 9999
            ? "radius/full"
            : `radius/${value}`;
        try {
          const variable = upsert(radiusCollection, name, "FLOAT", value);
          result.radiusVariables.set(value, variable);
          if (debugMode) {
            console.log(`Synced Radius Variable "${name}"... ✓`);
          }
        } catch (err) {
          console.error(`Failed to create radius variable ${value}: ${err}`);
        }
      }
    }
  } catch (err) {
    console.error(`Failed to create variable collections: ${err}`);
  }

  console.log(`[Variables] Created/synced ${result.totalCreated} new variables`);
  return result;
}

/**
 * Generate Figma variables from design tokens.
 * Returns total count of variables created.
 */
export async function generateVariables(
  colorTokens: ColorToken[],
  spacingScale: number[],
  radiusScale: number[],
  debugMode?: boolean,
  options?: GenerateVariablesOptions
): Promise<number> {
  const res = await generateAndCollectVariables(
    colorTokens,
    spacingScale,
    radiusScale,
    debugMode,
    options
  );
  return res.totalCreated;
}
