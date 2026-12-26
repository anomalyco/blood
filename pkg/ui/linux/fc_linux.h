// Shared Fontconfig face lookup for text_linux.c and wgpu_linux.c (included only where
// <fontconfig/fontconfig.h> is available, so wgpu_linux.c need not link text_linux.c).
#ifndef BLOOD_UI_FC_LINUX_H
#define BLOOD_UI_FC_LINUX_H

#include <fontconfig/fontconfig.h>
#include <stdbool.h>
#include <stddef.h>
#include <stdio.h>
#include <string.h>
#include <strings.h>

static inline bool ui_fc_name_matches(FcPattern *m, const char *object, const char *want) {
    FcChar8 *got = NULL;
    for (int i = 0; FcPatternGetString(m, object, i, &got) == FcResultMatch; i++) {
        if (got && strcasecmp((const char *)got, want) == 0) return true;
    }
    return false;
}

static inline bool ui_fc_copy_file(
    FcPattern *m, char *path, size_t cap, int *index_out, size_t *len_out
) {
    FcChar8 *file = NULL;
    int face_ix = 0;
    if (FcPatternGetString(m, FC_FILE, 0, &file) != FcResultMatch || !file) return false;
    if (FcPatternGetInteger(m, FC_INDEX, 0, &face_ix) != FcResultMatch) face_ix = 0;
    int nw = snprintf(path, cap, "%s", (const char *)file);
    if (nw <= 0 || (size_t)nw >= cap) return false;
    if (index_out) *index_out = face_ix;
    if (len_out) *len_out = (size_t)nw;
    return true;
}

// True when 'm' relies on OpenType variation coordinates rather than a static face or named
// instance (named instances have FC_VARIABLE=false and encode the instance in FC_INDEX >> 16,
// which FT_New_Face applies directly).
static inline bool ui_fc_needs_variations(FcPattern *m) {
#ifdef FC_FONT_VARIATIONS
    FcChar8 *vars = NULL;
    for (int i = 0; FcPatternGetString(m, FC_FONT_VARIATIONS, i, &vars) == FcResultMatch; i++) {
        if (vars && vars[0] != '\0') return true;
    }
#endif
#ifdef FC_VARIABLE
    FcBool is_var = FcFalse;
    if (FcPatternGetBool(m, FC_VARIABLE, 0, &is_var) == FcResultMatch && is_var == FcTrue) {
        return true;
    }
#endif
    return false;
}

// Rejects upright faces that Fontconfig only marked slanted via a synthetic shear matrix,
// variation-dependent matches, and (for semibold/bold slanted requests) lighter or synthetically
// emboldened faces, because both hosts load only (file, index) without applying FC_MATRIX,
// FC_EMBOLDEN, or FC_FONT_VARIATIONS.
static inline bool ui_fc_has_real_slant(FcPattern *m, int want_weight) {
    int got = FC_SLANT_ROMAN;
    if (FcPatternGetInteger(m, FC_SLANT, 0, &got) != FcResultMatch || got <= FC_SLANT_ROMAN) {
        return false;
    }
    FcMatrix *mat = NULL;
    if (FcPatternGetMatrix(m, FC_MATRIX, 0, &mat) == FcResultMatch && mat && mat->xy != 0.0) {
        return false;
    }
    if (ui_fc_needs_variations(m)) return false;
    if (want_weight >= FC_WEIGHT_SEMIBOLD) {
        double got_w = 0.0;
        if (FcPatternGetDouble(m, FC_WEIGHT, 0, &got_w) != FcResultMatch ||
            got_w < (double)FC_WEIGHT_SEMIBOLD) {
            return false;
        }
        FcBool emb = FcFalse;
        if (FcPatternGetBool(m, FC_EMBOLDEN, 0, &emb) == FcResultMatch && emb == FcTrue) {
            return false;
        }
    }
    return true;
}

// Matches a Fontconfig family at 'weight' and 'slant'. With 'exact', only a face whose own
// FC_FAMILY equals 'name' counts; otherwise Fontconfig's alias substitution resolves it.
static inline bool ui_fc_find_family(
    const char *name, int weight, int slant, bool exact,
    char *path, size_t cap, int *index_out, size_t *len_out
) {
    FcPattern *pat = FcPatternCreate();
    if (!pat) return false;
    FcPatternAddString(pat, FC_FAMILY, (const FcChar8 *)name);
    FcPatternAddInteger(pat, FC_WEIGHT, weight);
    if (slant != FC_SLANT_ROMAN) FcPatternAddInteger(pat, FC_SLANT, slant);
    FcConfigSubstitute(NULL, pat, FcMatchPattern);
    FcDefaultSubstitute(pat);
    FcResult res = FcResultNoMatch;
    FcPattern *m = FcFontMatch(NULL, pat, &res);
    bool ok = false;
    if (m) {
        if ((!exact || ui_fc_name_matches(m, FC_FAMILY, name)) &&
            (slant == FC_SLANT_ROMAN || ui_fc_has_real_slant(m, weight))) {
            ok = ui_fc_copy_file(m, path, cap, index_out, len_out);
        }
        FcPatternDestroy(m);
    }
    FcPatternDestroy(pat);
    return ok;
}

// Looks up an exact PostScript name via FcFontList so pattern substitution cannot inject a
// default FC_FAMILY that outranks FC_POSTSCRIPT_NAME in FcFontMatch, and without constraining
// FC_WEIGHT since a PostScript name already selects the face's weight and slant.
static inline bool ui_fc_find_postscript(
    const char *name, char *path, size_t cap, int *index_out, size_t *len_out
) {
    FcPattern *pat = FcPatternCreate();
    if (!pat) return false;
    FcPatternAddString(pat, FC_POSTSCRIPT_NAME, (const FcChar8 *)name);
    FcObjectSet *os = FcObjectSetBuild(FC_FILE, FC_INDEX, FC_POSTSCRIPT_NAME, (char *)NULL);
    FcFontSet *fs = os ? FcFontList(NULL, pat, os) : NULL;
    bool ok = false;
    if (fs) {
        for (int i = 0; i < fs->nfont; i++) {
            if (ui_fc_name_matches(fs->fonts[i], FC_POSTSCRIPT_NAME, name) &&
                ui_fc_copy_file(fs->fonts[i], path, cap, index_out, len_out)) {
                ok = true;
                break;
            }
        }
        FcFontSetDestroy(fs);
    }
    if (os) FcObjectSetDestroy(os);
    FcPatternDestroy(pat);
    return ok;
}

// Parses a generic Fontconfig alias ("monospace", "sans-serif", "serif", "system-ui") with an
// optional ":italic" or ":oblique" suffix into 'family' and '*slant_out'.
static inline bool ui_fc_parse_generic(
    const char *name, char *family, size_t cap, int *slant_out
) {
    const char *colon = strchr(name, ':');
    size_t n = colon ? (size_t)(colon - name) : strlen(name);
    if (n == 0u || n >= cap) return false;
    int slant = FC_SLANT_ROMAN;
    if (colon) {
        if (strcasecmp(colon + 1, "italic") == 0) slant = FC_SLANT_ITALIC;
        else if (strcasecmp(colon + 1, "oblique") == 0) slant = FC_SLANT_OBLIQUE;
        else return false;
    }
    memcpy(family, name, n);
    family[n] = '\0';
    if (strcasecmp(family, "monospace") != 0 && strcasecmp(family, "sans-serif") != 0 &&
        strcasecmp(family, "serif") != 0 && strcasecmp(family, "system-ui") != 0) {
        return false;
    }
    *slant_out = slant;
    return true;
}

// Resolves a non-path face spec: exact family, then exact PostScript name, then a generic
// Fontconfig alias (with optional ":italic" / ":oblique").
static inline bool ui_fc_resolve_name(
    const char *name, int weight, char *path, size_t cap, int *index_out, size_t *len_out
) {
    if (ui_fc_find_family(name, weight, FC_SLANT_ROMAN, true, path, cap, index_out, len_out)) {
        return true;
    }
    if (ui_fc_find_postscript(name, path, cap, index_out, len_out)) return true;
    char base[16];
    int slant = FC_SLANT_ROMAN;
    if (ui_fc_parse_generic(name, base, sizeof(base), &slant)) {
        return ui_fc_find_family(base, weight, slant, false, path, cap, index_out, len_out);
    }
    return false;
}

#endif
