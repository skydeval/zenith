/*
 * Each preset backdrop's own colours for Horizon's buttons, tabs, badges and
 * player, in light, dim and dark: the palettes from the
 * Backdrop Themes sample page. Generated from that page's data;
 * every text colour was checked to 4.5:1 and every filled shape to 3:1
 * against what it sits on (Starfield's deep blues on dim and dark excepted,
 * by choice). Custom backdrops have none: they keep the theme's
 * own colours until they get their own treatment.
 */
export type PaletteMode = 'light' | 'dim' | 'dark'
export type BackdropPalette = {
  bg: string
  surface: string
  fg: string
  muted: string
  line: string
  accent: string
  accentInk: string
  /** The badge, "Show N new", scrollbar thumbs. */
  accent2: string
  accent2Ink: string
  /** The second accent as text (hashtags). */
  accent2t: string
  like: string
  repost: string
  quote: string
  /** The music player's play/pause button, where it isn't the accent. */
  player?: string
  playerInk?: string
  /** A thin edge round a soft play/pause button. */
  playEdge?: string
  /** The music window's outline, where it isn't the player colour. */
  playerEdge?: string
  /** A thin ring round a pale outline, on light. */
  playerRing?: string
  /** An outline that runs the backdrop's colours. */
  playerEdgeImg?: string
  /** A soft New post button (light, on the bright many-colour backdrops). */
  primaryBg?: string
  primaryInk?: string
  primaryEdge?: string
  /** A selected-tab underline that runs the backdrop's colours. */
  tabLine?: string
}
/** "Show N new" stepping through the backdrop's colours: [fill, text] per mode, and an edge on light. */
export type ShowNewCycle = Record<PaletteMode, [string, string][]> & {edge?: Partial<Record<PaletteMode, string>>}

export const BACKDROP_PALETTES: Readonly<Record<string, Record<PaletteMode, BackdropPalette>>> = {
  'pride.lesbian': {
    light: {bg: "#FAF1EE", surface: "#FFFFFF", fg: "#24131A", muted: "#6F5560", line: "#EEDAD6", accent: "#A30262", accentInk: "#FFFFFF", accent2: "#B83A0E", accent2Ink: "#FFFFFF", accent2t: "#B83A0E", like: "#C8283C", repost: "#23813A", quote: "#7A4FD0"},
    dim: {bg: "#23161C", surface: "#2B1B22", fg: "#F6EAEF", muted: "#BCA3AE", line: "#452E38", accent: "#EE8CC6", accentInk: "#2B0619", accent2: "#FF9A56", accent2Ink: "#2A1003", accent2t: "#FF9A56", like: "#FF6B6B", repost: "#6AD884", quote: "#BCA3FF"},
    dark: {bg: "#120C0F", surface: "#1A1216", fg: "#F2E6EB", muted: "#AD95A0", line: "#33242B", accent: "#E883BF", accentInk: "#2B0619", accent2: "#FF9A56", accent2Ink: "#2A1003", accent2t: "#FF9A56", like: "#FF6B6B", repost: "#62D27C", quote: "#B79BFF"},
  },
  'pride.trans': {
    light: {bg: "#F1F7FB", surface: "#FFFFFF", fg: "#121A22", muted: "#52627A", line: "#D8E6EF", accent: "#0B6A93", accentInk: "#FFFFFF", accent2: "#B23E64", accent2Ink: "#FFFFFF", accent2t: "#B23E64", like: "#D02F4F", repost: "#23813A", quote: "#7A4FD0", player: "#B23E64", playerInk: "#FFFFFF"},
    dim: {bg: "#172230", surface: "#1D2938", fg: "#EAF2F8", muted: "#A0B1C2", line: "#2E3F52", accent: "#5BCEFA", accentInk: "#062230", accent2: "#F5A9B8", accent2Ink: "#3A0E18", accent2t: "#F5A9B8", like: "#FF6F98", repost: "#6AD884", quote: "#BCA3FF", player: "#F5A9B8", playerInk: "#3A0E18"},
    dark: {bg: "#0B1117", surface: "#121A22", fg: "#E6EEF5", muted: "#96A6B6", line: "#22303D", accent: "#5BCEFA", accentInk: "#062230", accent2: "#F5A9B8", accent2Ink: "#3A0E18", accent2t: "#F5A9B8", like: "#FF6F98", repost: "#62D27C", quote: "#B79BFF", player: "#F5A9B8", playerInk: "#3A0E18"},
  },
  'pride.transfeminine': {
    light: {bg: "#FBF2F6", surface: "#FFFFFF", fg: "#23141B", muted: "#6C5562", line: "#F0DCE5", accent: "#B0306C", accentInk: "#FFFFFF", accent2: "#E0609A", accent2Ink: "#3A0A20", accent2t: "#8E2A5E", like: "#C8283C", repost: "#23813A", quote: "#7A4FD0", player: "#0A6E8F", playerInk: "#FFFFFF", playerEdge: "#FFFFFF", playerRing: "#0A6E8F"},
    dim: {bg: "#241820", surface: "#2C1E27", fg: "#F7EBF1", muted: "#BFA6B3", line: "#47303D", accent: "#FE8CBF", accentInk: "#33081C", accent2: "#FFB5D6", accent2Ink: "#4A0E2A", accent2t: "#FFB5D6", like: "#FF6B6B", repost: "#6AD884", quote: "#BCA3FF", player: "#73DEFF", playerInk: "#062530", playerEdge: "#FFFFFF"},
    dark: {bg: "#130D11", surface: "#1B1318", fg: "#F3E7ED", muted: "#AF97A3", line: "#35252E", accent: "#FE8CBF", accentInk: "#33081C", accent2: "#FFB5D6", accent2Ink: "#4A0E2A", accent2t: "#FFB5D6", like: "#FF6B6B", repost: "#62D27C", quote: "#B79BFF", player: "#73DEFF", playerInk: "#062530", playerEdge: "#FFFFFF"},
  },
  'pride.transmasculine': {
    light: {bg: "#EFF8FB", surface: "#FFFFFF", fg: "#10191F", muted: "#4F6474", line: "#D5E8EF", accent: "#0A7096", accentInk: "#FFFFFF", accent2: "#2A9CC4", accent2Ink: "#062530", accent2t: "#08506B", like: "#C4285A", repost: "#23813A", quote: "#7A4FD0", player: "#B8336F", playerInk: "#FFFFFF", playerEdge: "#FFFFFF", playerRing: "#B8336F"},
    dim: {bg: "#15232C", surface: "#1B2B35", fg: "#E8F4F8", muted: "#9DB4C0", line: "#2C4350", accent: "#74DFFF", accentInk: "#062530", accent2: "#9AEBFF", accent2Ink: "#062530", accent2t: "#9AEBFF", like: "#FF7AA0", repost: "#6AD884", quote: "#BCA3FF", player: "#FF8ABD", playerInk: "#3A0A20", playerEdge: "#FFFFFF"},
    dark: {bg: "#0A1216", surface: "#10191F", fg: "#E4F0F5", muted: "#92A8B4", line: "#1F2E37", accent: "#74DFFF", accentInk: "#062530", accent2: "#9AEBFF", accent2Ink: "#062530", accent2t: "#9AEBFF", like: "#FF6F98", repost: "#62D27C", quote: "#B79BFF", player: "#FF8ABD", playerInk: "#3A0A20", playerEdge: "#FFFFFF"},
  },
  'pride.bi': {
    light: {bg: "#F6F2F9", surface: "#FFFFFF", fg: "#1B1424", muted: "#625872", line: "#E5DDEE", accent: "#B8025F", accentInk: "#FFFFFF", accent2: "#0038A8", accent2Ink: "#FFFFFF", accent2t: "#0038A8", like: "#C8283C", repost: "#23813A", quote: "#7A4FD0", player: "#9B4F96", playerInk: "#FFFFFF"},
    dim: {bg: "#1D1830", surface: "#241E38", fg: "#EEEAF6", muted: "#ADA5C2", line: "#3A3252", accent: "#FF5FA8", accentInk: "#2B0619", accent2: "#8FA8FF", accent2Ink: "#04133A", accent2t: "#8FA8FF", like: "#FF6B6B", repost: "#6AD884", quote: "#BCA3FF", player: "#D29BD0", playerInk: "#2A0A28"},
    dark: {bg: "#0F0C18", surface: "#16121F", fg: "#ECE8F4", muted: "#A39CB6", line: "#2B2438", accent: "#FF5FA8", accentInk: "#2B0619", accent2: "#8FA8FF", accent2Ink: "#04133A", accent2t: "#8FA8FF", like: "#FF6B6B", repost: "#62D27C", quote: "#B79BFF", player: "#D29BD0", playerInk: "#2A0A28"},
  },
  'pride.rainbow': {
    light: {bg: "#F5F5F7", surface: "#FFFFFF", fg: "#15161B", muted: "#5A5D6B", line: "#E2E2E8", accent: "#0045E6", accentInk: "#FFFFFF", accent2: "#E07800", accent2Ink: "#2A1500", accent2t: "#A04E00", like: "#C4285A", repost: "#23813A", quote: "#7A4FD0", player: "#BDE8C9", playerInk: "#0B4A22", playEdge: "#5DB57A", playerEdge: "#008026", playerEdgeImg: "linear-gradient(135deg, #E40303, #FF8C00, #FFED00, #008026, #004DFF, #750787)", primaryBg: "#C9D8FF", primaryInk: "#0B2E8A", primaryEdge: "#6B8EF7", tabLine: "linear-gradient(90deg, #E40303, #FF8C00, #FFED00, #008026, #004DFF, #750787)"},
    dim: {bg: "#1A1C24", surface: "#20232D", fg: "#ECEDF2", muted: "#A3A7B6", line: "#343846", accent: "#6E9BFF", accentInk: "#05163F", accent2: "#FF8C00", accent2Ink: "#2A1500", accent2t: "#FF8C00", like: "#FF7AA0", repost: "#6AD884", quote: "#BCA3FF", player: "#4ADE80", playerInk: "#052E16", playerEdgeImg: "linear-gradient(135deg, #FF4D4D, #FF8C00, #FFED00, #3DCB6A, #6E9BFF, #B05CC8)", tabLine: "linear-gradient(90deg, #FF4D4D, #FF8C00, #FFED00, #3DCB6A, #6E9BFF, #B05CC8)"},
    dark: {bg: "#0E0F13", surface: "#15171D", fg: "#E8E9EE", muted: "#999DAC", line: "#262934", accent: "#6E9BFF", accentInk: "#05163F", accent2: "#FF8C00", accent2Ink: "#2A1500", accent2t: "#FF8C00", like: "#FF6F98", repost: "#62D27C", quote: "#B79BFF", player: "#4ADE80", playerInk: "#052E16", playerEdgeImg: "linear-gradient(135deg, #FF4D4D, #FF8C00, #FFED00, #3DCB6A, #6E9BFF, #B05CC8)", tabLine: "linear-gradient(90deg, #FF4D4D, #FF8C00, #FFED00, #3DCB6A, #6E9BFF, #B05CC8)"},
  },
  'pride.philly': {
    light: {bg: "#F6F3EF", surface: "#FFFFFF", fg: "#1A1510", muted: "#625A50", line: "#E6DFD6", accent: "#784F17", accentInk: "#FFFFFF", accent2: "#E07800", accent2Ink: "#1A1206", accent2t: "#A04E00", like: "#C4285A", repost: "#23813A", quote: "#7A4FD0", player: "#BDE8C9", playerInk: "#0B4A22", playEdge: "#5DB57A", playerEdgeImg: "linear-gradient(135deg, #000000, #784F17, #E40303, #FF8C00, #FFED00, #008026, #004DFF, #750787)", primaryBg: "#EAD7BF", primaryInk: "#4A2E0A", primaryEdge: "#B88A57", tabLine: "linear-gradient(90deg, #000000, #784F17, #E40303, #FF8C00, #FFED00, #008026, #004DFF, #750787)"},
    dim: {bg: "#1E1B18", surface: "#262220", fg: "#F1ECE6", muted: "#B0A69B", line: "#3B3530", accent: "#D29A5C", accentInk: "#241505", accent2: "#FF8C00", accent2Ink: "#2A1500", accent2t: "#FF8C00", like: "#FF7AA0", repost: "#6AD884", quote: "#BCA3FF", player: "#4ADE80", playerInk: "#052E16", playerEdgeImg: "linear-gradient(135deg, #C48A4E, #FF4D4D, #FF8C00, #FFED00, #3DCB6A, #6E9BFF, #B05CC8)", tabLine: "linear-gradient(90deg, #C48A4E, #FF4D4D, #FF8C00, #FFED00, #3DCB6A, #6E9BFF, #B05CC8)"},
    dark: {bg: "#100E0C", surface: "#181513", fg: "#EEE8E2", muted: "#A39A90", line: "#2B2622", accent: "#D29A5C", accentInk: "#241505", accent2: "#FF8C00", accent2Ink: "#2A1500", accent2t: "#FF8C00", like: "#FF6F98", repost: "#62D27C", quote: "#B79BFF", player: "#4ADE80", playerInk: "#052E16", playerEdgeImg: "linear-gradient(135deg, #C48A4E, #FF4D4D, #FF8C00, #FFED00, #3DCB6A, #6E9BFF, #B05CC8)", tabLine: "linear-gradient(90deg, #C48A4E, #FF4D4D, #FF8C00, #FFED00, #3DCB6A, #6E9BFF, #B05CC8)"},
  },
  'pride.queer': {
    light: {bg: "#F4F6F8", surface: "#FFFFFF", fg: "#14171C", muted: "#586070", line: "#E0E5EA", accent: "#0070A8", accentInk: "#FFFFFF", accent2: "#B08600", accent2Ink: "#1A1206", accent2t: "#7A5A00", like: "#C4285A", repost: "#23813A", quote: "#7A4FD0", player: "#E3F5B5", playerInk: "#2E4A00", playEdge: "#8DBA1A", playerEdgeImg: "linear-gradient(135deg, #000000, #99D9EA, #00A2E8, #B5E61D, #FFC90E, #FD6666, #FFAEC9)", primaryBg: "#CDEBF8", primaryInk: "#003A57", primaryEdge: "#5BB8E0", tabLine: "linear-gradient(90deg, #000000, #99D9EA, #00A2E8, #B5E61D, #FFC90E, #FD6666, #FFAEC9)"},
    dim: {bg: "#1A1D24", surface: "#20242C", fg: "#ECEEF2", muted: "#A3A9B6", line: "#343A45", accent: "#00A2E8", accentInk: "#001F2E", accent2: "#FFC90E", accent2Ink: "#1A1206", accent2t: "#FFC90E", like: "#FF7AA0", repost: "#6AD884", quote: "#BCA3FF", player: "#B5E61D", playerInk: "#1E2E00", playerEdgeImg: "linear-gradient(135deg, #99D9EA, #00A2E8, #B5E61D, #FFFFFF, #FFC90E, #FD6666, #FFAEC9)", tabLine: "linear-gradient(90deg, #99D9EA, #00A2E8, #B5E61D, #FFFFFF, #FFC90E, #FD6666, #FFAEC9)"},
    dark: {bg: "#0E1013", surface: "#15181D", fg: "#E8EAEE", muted: "#999FAC", line: "#262A32", accent: "#00A2E8", accentInk: "#001F2E", accent2: "#FFC90E", accent2Ink: "#1A1206", accent2t: "#FFC90E", like: "#FF6F98", repost: "#62D27C", quote: "#B79BFF", player: "#B5E61D", playerInk: "#1E2E00", playerEdgeImg: "linear-gradient(135deg, #99D9EA, #00A2E8, #B5E61D, #FFFFFF, #FFC90E, #FD6666, #FFAEC9)", tabLine: "linear-gradient(90deg, #99D9EA, #00A2E8, #B5E61D, #FFFFFF, #FFC90E, #FD6666, #FFAEC9)"},
  },
  'pride.gay': {
    light: {bg: "#EFF7F5", surface: "#FFFFFF", fg: "#10201B", muted: "#4C6560", line: "#D6EAE4", accent: "#06775F", accentInk: "#FFFFFF", accent2: "#3B6FB0", accent2Ink: "#FFFFFF", accent2t: "#3B6FB0", like: "#C4285A", repost: "#23813A", quote: "#7A4FD0", player: "#3D1A78", playerInk: "#FFFFFF"},
    dim: {bg: "#15211F", surface: "#1B2926", fg: "#E6F2EF", muted: "#9BB3AD", line: "#2C403B", accent: "#26CEAA", accentInk: "#04241D", accent2: "#7BADE2", accent2Ink: "#0A1A33", accent2t: "#7BADE2", like: "#FF7AA0", repost: "#6AD884", quote: "#BCA3FF", player: "#A58BE0", playerInk: "#1A0A33"},
    dark: {bg: "#0A1311", surface: "#101A18", fg: "#E2EFEB", muted: "#91A8A2", line: "#1E2D29", accent: "#26CEAA", accentInk: "#04241D", accent2: "#7BADE2", accent2Ink: "#0A1A33", accent2t: "#7BADE2", like: "#FF6F98", repost: "#62D27C", quote: "#B79BFF", player: "#A58BE0", playerInk: "#1A0A33"},
  },
  'pride.pan': {
    light: {bg: "#F7F5F6", surface: "#FFFFFF", fg: "#1A1418", muted: "#5F5660", line: "#E6E1E4", accent: "#C8106A", accentInk: "#FFFFFF", accent2: "#0A73B5", accent2Ink: "#FFFFFF", accent2t: "#0A73B5", like: "#C8283C", repost: "#23813A", quote: "#7A4FD0", player: "#FFF1A8", playerInk: "#4A3B00", playEdge: "#C9A800", playerEdgeImg: "linear-gradient(135deg, #FF218C, #FFD800, #21B1FF)", primaryBg: "#FFD0E6", primaryInk: "#6A0838", primaryEdge: "#E0609A", tabLine: "linear-gradient(90deg, #FF218C, #FFD800, #21B1FF)"},
    dim: {bg: "#1A171D", surface: "#1E1A24", fg: "#F0ECF2", muted: "#ADA4B4", line: "#362F3E", accent: "#FF218C", accentInk: "#2A0414", accent2: "#21B1FF", accent2Ink: "#03213A", accent2t: "#21B1FF", like: "#FF6B6B", repost: "#6AD884", quote: "#BCA3FF", player: "#FFD800", playerInk: "#2A2300", playerEdgeImg: "linear-gradient(135deg, #FF218C, #FFD800, #21B1FF)", tabLine: "linear-gradient(90deg, #FF218C, #FFD800, #21B1FF)"},
    dark: {bg: "#0F0D11", surface: "#16131A", fg: "#ECE8EF", muted: "#A29AAA", line: "#29242F", accent: "#FF218C", accentInk: "#2A0414", accent2: "#21B1FF", accent2Ink: "#03213A", accent2t: "#21B1FF", like: "#FF6B6B", repost: "#62D27C", quote: "#B79BFF", player: "#FFD800", playerInk: "#2A2300", playerEdgeImg: "linear-gradient(135deg, #FF218C, #FFD800, #21B1FF)", tabLine: "linear-gradient(90deg, #FF218C, #FFD800, #21B1FF)"},
  },
  'pride.omnisexual': {
    light: {bg: "#F5F3FB", surface: "#FFFFFF", fg: "#17132A", muted: "#5D5878", line: "#E3DEF2", accent: "#B8238A", accentInk: "#FFFFFF", accent2: "#645CFC", accent2Ink: "#FFFFFF", accent2t: "#645CFC", like: "#C8283C", repost: "#23813A", quote: "#7A4FD0", player: "#5A2A8C", playerInk: "#FFFFFF"},
    dim: {bg: "#1D1828", surface: "#221A2C", fg: "#F0ECF8", muted: "#AEA6C6", line: "#3A3150", accent: "#FC54BC", accentInk: "#2A0420", accent2: "#8CA4FC", accent2Ink: "#0A1440", accent2t: "#8CA4FC", like: "#FF6B6B", repost: "#6AD884", quote: "#BCA3FF", player: "#9C7BD6", playerInk: "#1A0A33"},
    dark: {bg: "#0F0C17", surface: "#16121F", fg: "#ECE8F5", muted: "#A39CB8", line: "#2A2438", accent: "#FC54BC", accentInk: "#2A0420", accent2: "#8CA4FC", accent2Ink: "#0A1440", accent2t: "#8CA4FC", like: "#FF6B6B", repost: "#62D27C", quote: "#B79BFF", player: "#9C7BD6", playerInk: "#1A0A33"},
  },
  'pride.polysexual': {
    light: {bg: "#F4F6F8", surface: "#FFFFFF", fg: "#14171C", muted: "#586070", line: "#E0E5EA", accent: "#0B6BC4", accentInk: "#FFFFFF", accent2: "#B8128A", accent2Ink: "#FFFFFF", accent2t: "#B8128A", like: "#C8283C", repost: "#23813A", quote: "#7A4FD0", player: "#C7F5DA", playerInk: "#064A24", playEdge: "#3DBF75", playerEdgeImg: "linear-gradient(135deg, #F61CB9, #07D569, #1C92F6)", primaryBg: "#CFE4FA", primaryInk: "#0A3A6B", primaryEdge: "#5FA2E8", tabLine: "linear-gradient(90deg, #F61CB9, #07D569, #1C92F6)"},
    dim: {bg: "#181C22", surface: "#1C2128", fg: "#ECEEF2", muted: "#A3A9B6", line: "#313844", accent: "#1C92F6", accentInk: "#03203A", accent2: "#F61CB9", accent2Ink: "#2A0420", accent2t: "#FF5CCB", like: "#FF6B6B", repost: "#6AD884", quote: "#BCA3FF", player: "#07D569", playerInk: "#032A14", playerEdgeImg: "linear-gradient(135deg, #F61CB9, #07D569, #1C92F6)", tabLine: "linear-gradient(90deg, #F61CB9, #07D569, #1C92F6)"},
    dark: {bg: "#0E1013", surface: "#15181D", fg: "#E8EAEE", muted: "#999FAC", line: "#262A32", accent: "#1C92F6", accentInk: "#03203A", accent2: "#F61CB9", accent2Ink: "#2A0420", accent2t: "#FF5CCB", like: "#FF6B6B", repost: "#62D27C", quote: "#B79BFF", player: "#07D569", playerInk: "#032A14", playerEdgeImg: "linear-gradient(135deg, #F61CB9, #07D569, #1C92F6)", tabLine: "linear-gradient(90deg, #F61CB9, #07D569, #1C92F6)"},
  },
  'pride.abrosexual': {
    light: {bg: "#F2F8F4", surface: "#FFFFFF", fg: "#12201A", muted: "#506559", line: "#DAEBE0", accent: "#2E7D4F", accentInk: "#FFFFFF", accent2: "#B23A63", accent2Ink: "#FFFFFF", accent2t: "#B23A63", like: "#C8283C", repost: "#23813A", quote: "#7A4FD0", player: "#B23A63", playerInk: "#FFFFFF"},
    dim: {bg: "#19211D", surface: "#1E2622", fg: "#EAF3EE", muted: "#A2B6AA", line: "#314038", accent: "#65C286", accentInk: "#0A2A16", accent2: "#E796B7", accent2Ink: "#2E0A1A", accent2t: "#E796B7", like: "#FF6B6B", repost: "#6AD884", quote: "#BCA3FF", player: "#E796B7", playerInk: "#2E0A1A"},
    dark: {bg: "#0D1310", surface: "#131A16", fg: "#E6F0EA", muted: "#97AA9E", line: "#22302A", accent: "#65C286", accentInk: "#0A2A16", accent2: "#E796B7", accent2Ink: "#2E0A1A", accent2t: "#E796B7", like: "#FF6B6B", repost: "#62D27C", quote: "#B79BFF", player: "#E796B7", playerInk: "#2E0A1A"},
  },
  'pride.ace': {
    light: {bg: "#F5F4F6", surface: "#FFFFFF", fg: "#161418", muted: "#5C5862", line: "#E3E0E6", accent: "#800080", accentInk: "#FFFFFF", accent2: "#9B4FB0", accent2Ink: "#FFFFFF", accent2t: "#9B4FB0", like: "#C4285A", repost: "#23813A", quote: "#7A4FD0", player: "#5E5E5E", playerInk: "#FFFFFF", playerEdge: "#FFFFFF", playerRing: "#5E5E5E"},
    dim: {bg: "#1C1B1E", surface: "#222125", fg: "#EEEDF0", muted: "#AAA6AF", line: "#38353C", accent: "#C77DC7", accentInk: "#2A0A2A", accent2: "#E0B3E0", accent2Ink: "#2A0A2A", accent2t: "#E0B3E0", like: "#FF7AA0", repost: "#6AD884", quote: "#BCA3FF", player: "#A3A3A3", playerInk: "#161418", playerEdge: "#FFFFFF"},
    dark: {bg: "#0F0E10", surface: "#161518", fg: "#EAE9EC", muted: "#9F9BA4", line: "#29272C", accent: "#C77DC7", accentInk: "#2A0A2A", accent2: "#E0B3E0", accent2Ink: "#2A0A2A", accent2t: "#E0B3E0", like: "#FF6F98", repost: "#62D27C", quote: "#B79BFF", player: "#A3A3A3", playerInk: "#161418", playerEdge: "#FFFFFF"},
  },
  'pride.demisexual': {
    light: {bg: "#F6F6F7", surface: "#FFFFFF", fg: "#151517", muted: "#5B5B62", line: "#E4E4E6", accent: "#6E0070", accentInk: "#FFFFFF", accent2: "#6B6B6B", accent2Ink: "#FFFFFF", accent2t: "#6B6B6B", like: "#C4285A", repost: "#23813A", quote: "#7A4FD0", player: "#2A2A2A", playerInk: "#FFFFFF"},
    dim: {bg: "#1D1D20", surface: "#232327", fg: "#EEEEF0", muted: "#A9A9B0", line: "#3A3A40", accent: "#C26BC4", accentInk: "#2A0A2A", accent2: "#D2D2D2", accent2Ink: "#151517", accent2t: "#D2D2D2", like: "#FF7AA0", repost: "#6AD884", quote: "#BCA3FF", player: "#FFFFFF", playerInk: "#151517"},
    dark: {bg: "#0F0F11", surface: "#161618", fg: "#EAEAEC", muted: "#9E9EA5", line: "#29292D", accent: "#C26BC4", accentInk: "#2A0A2A", accent2: "#D2D2D2", accent2Ink: "#151517", accent2t: "#D2D2D2", like: "#FF6F98", repost: "#62D27C", quote: "#B79BFF", player: "#FFFFFF", playerInk: "#151517"},
  },
  'pride.graysexual': {
    light: {bg: "#F6F2F8", surface: "#FFFFFF", fg: "#1A1220", muted: "#62566A", line: "#E7DEEC", accent: "#740195", accentInk: "#FFFFFF", accent2: "#6B6B6B", accent2Ink: "#FFFFFF", accent2t: "#6B6B6B", like: "#C4285A", repost: "#23813A", quote: "#7A4FD0", player: "#6B6B6B", playerInk: "#FFFFFF", playerEdge: "#740195"},
    dim: {bg: "#1E1724", surface: "#241C2B", fg: "#F1EAF5", muted: "#B1A5BA", line: "#3D3147", accent: "#C27FE0", accentInk: "#2A0A33", accent2: "#B2B2B2", accent2Ink: "#1A1220", accent2t: "#B2B2B2", like: "#FF7AA0", repost: "#6AD884", quote: "#BCA3FF", player: "#B2B2B2", playerInk: "#1A1220", playerEdge: "#C27FE0"},
    dark: {bg: "#100C13", surface: "#17121B", fg: "#EDE6F1", muted: "#A59AAE", line: "#2B2231", accent: "#C27FE0", accentInk: "#2A0A33", accent2: "#B2B2B2", accent2Ink: "#1A1220", accent2t: "#B2B2B2", like: "#FF6F98", repost: "#62D27C", quote: "#B79BFF", player: "#B2B2B2", playerInk: "#1A1220", playerEdge: "#C27FE0"},
  },
  'pride.aromantic': {
    light: {bg: "#F3F7F3", surface: "#FFFFFF", fg: "#131A13", muted: "#56625A", line: "#DFE8DF", accent: "#2A7A2E", accentInk: "#FFFFFF", accent2: "#4F7F1F", accent2Ink: "#FFFFFF", accent2t: "#4F7F1F", like: "#C4285A", repost: "#23813A", quote: "#7A4FD0", player: "#5E5E5E", playerInk: "#FFFFFF", playerEdge: "#FFFFFF", playerRing: "#5E5E5E"},
    dim: {bg: "#1A1F1B", surface: "#1F2520", fg: "#ECF1EC", muted: "#A6B0A7", line: "#343D35", accent: "#5CC062", accentInk: "#082A0A", accent2: "#A7D379", accent2Ink: "#1A2A08", accent2t: "#A7D379", like: "#FF7AA0", repost: "#6AD884", quote: "#BCA3FF", player: "#A9A9A9", playerInk: "#131A13", playerEdge: "#FFFFFF"},
    dark: {bg: "#0E110E", surface: "#141814", fg: "#E8EDE8", muted: "#9BA59C", line: "#262C26", accent: "#5CC062", accentInk: "#082A0A", accent2: "#A7D379", accent2Ink: "#1A2A08", accent2t: "#A7D379", like: "#FF6F98", repost: "#62D27C", quote: "#B79BFF", player: "#A9A9A9", playerInk: "#131A13", playerEdge: "#FFFFFF"},
  },
  'pride.demiromantic': {
    light: {bg: "#F6F6F7", surface: "#FFFFFF", fg: "#151517", muted: "#5B5B62", line: "#E4E4E6", accent: "#2D7F31", accentInk: "#FFFFFF", accent2: "#6B6B6B", accent2Ink: "#FFFFFF", accent2t: "#6B6B6B", like: "#C4285A", repost: "#23813A", quote: "#7A4FD0", player: "#2A2A2A", playerInk: "#FFFFFF"},
    dim: {bg: "#1D1D20", surface: "#232327", fg: "#EEEEF0", muted: "#A9A9B0", line: "#3A3A40", accent: "#5CC062", accentInk: "#082A0A", accent2: "#D2D2D2", accent2Ink: "#151517", accent2t: "#D2D2D2", like: "#FF7AA0", repost: "#6AD884", quote: "#BCA3FF", player: "#FFFFFF", playerInk: "#151517"},
    dark: {bg: "#0F0F11", surface: "#161618", fg: "#EAEAEC", muted: "#9E9EA5", line: "#29292D", accent: "#5CC062", accentInk: "#082A0A", accent2: "#D2D2D2", accent2Ink: "#151517", accent2t: "#D2D2D2", like: "#FF6F98", repost: "#62D27C", quote: "#B79BFF", player: "#FFFFFF", playerInk: "#151517"},
  },
  'pride.grayromantic': {
    light: {bg: "#F1F7F2", surface: "#FFFFFF", fg: "#111C13", muted: "#536456", line: "#DCEADF", accent: "#087D16", accentInk: "#FFFFFF", accent2: "#6B6B6B", accent2Ink: "#FFFFFF", accent2t: "#6B6B6B", like: "#C4285A", repost: "#23813A", quote: "#7A4FD0", player: "#6B6B6B", playerInk: "#FFFFFF", playerEdge: "#087D16"},
    dim: {bg: "#19211B", surface: "#1F2620", fg: "#EAF3EC", muted: "#A3B5A6", line: "#334036", accent: "#4CC25A", accentInk: "#062A0A", accent2: "#B2B2B2", accent2Ink: "#111C13", accent2t: "#B2B2B2", like: "#FF7AA0", repost: "#6AD884", quote: "#BCA3FF", player: "#B2B2B2", playerInk: "#111C13", playerEdge: "#4CC25A"},
    dark: {bg: "#0C130E", surface: "#121A14", fg: "#E6F0E8", muted: "#98AA9B", line: "#223025", accent: "#4CC25A", accentInk: "#062A0A", accent2: "#B2B2B2", accent2Ink: "#111C13", accent2t: "#B2B2B2", like: "#FF6F98", repost: "#62D27C", quote: "#B79BFF", player: "#B2B2B2", playerInk: "#111C13", playerEdge: "#4CC25A"},
  },
  'pride.aroace': {
    light: {bg: "#F8F5EF", surface: "#FFFFFF", fg: "#1C1710", muted: "#615A4E", line: "#EBE4D7", accent: "#A85F00", accentInk: "#FFFFFF", accent2: "#2E6E9E", accent2Ink: "#FFFFFF", accent2t: "#2E6E9E", like: "#C4285A", repost: "#23813A", quote: "#7A4FD0", player: "#8A7300", playerInk: "#FFFFFF"},
    dim: {bg: "#161D2B", surface: "#1A2234", fg: "#EAEFF7", muted: "#A3AFC4", line: "#2E3A52", accent: "#F0A030", accentInk: "#2A1700", accent2: "#62AEDC", accent2Ink: "#06202F", accent2t: "#62AEDC", like: "#FF7AA0", repost: "#6AD884", quote: "#BCA3FF", player: "#ECCD00", playerInk: "#2A2300"},
    dark: {bg: "#0A0F18", surface: "#101725", fg: "#E6ECF5", muted: "#98A4BA", line: "#1F2A3E", accent: "#F0A030", accentInk: "#2A1700", accent2: "#62AEDC", accent2Ink: "#06202F", accent2t: "#62AEDC", like: "#FF6F98", repost: "#62D27C", quote: "#B79BFF", player: "#ECCD00", playerInk: "#2A2300"},
  },
  'pride.nonbinary': {
    light: {bg: "#F6F5F7", surface: "#FFFFFF", fg: "#161518", muted: "#5C5A62", line: "#E4E2E7", accent: "#7A3DB0", accentInk: "#FFFFFF", accent2: "#958900", accent2Ink: "#1A1A06", accent2t: "#6E6500", like: "#C4285A", repost: "#23813A", quote: "#7A4FD0", player: "#FFF7A0", playerInk: "#4A4400", playEdge: "#B5AA00"},
    dim: {bg: "#1E1E20", surface: "#232325", fg: "#EEEEEF", muted: "#AAAAAE", line: "#3A3A3D", accent: "#B488E0", accentInk: "#1E0A33", accent2: "#FCF434", accent2Ink: "#1A1A06", accent2t: "#FCF434", like: "#FF7AA0", repost: "#6AD884", quote: "#BCA3FF", player: "#FCF434", playerInk: "#1A1A06"},
    dark: {bg: "#111112", surface: "#18181A", fg: "#EBEBEC", muted: "#A0A0A4", line: "#2B2B2E", accent: "#B488E0", accentInk: "#1E0A33", accent2: "#FCF434", accent2Ink: "#1A1A06", accent2t: "#FCF434", like: "#FF6F98", repost: "#62D27C", quote: "#B79BFF", player: "#FCF434", playerInk: "#1A1A06"},
  },
  'pride.genderqueer': {
    light: {bg: "#F6F2F9", surface: "#FFFFFF", fg: "#18131D", muted: "#5F5768", line: "#E6DEEE", accent: "#7E46A8", accentInk: "#FFFFFF", accent2: "#4A8123", accent2Ink: "#FFFFFF", accent2t: "#4A8123", like: "#C4285A", repost: "#23813A", quote: "#7A4FD0", player: "#4A8123", playerInk: "#FFFFFF", playerEdge: "#FFFFFF", playerRing: "#4A8123"},
    dim: {bg: "#1C1922", surface: "#211E26", fg: "#EFECF3", muted: "#ADA6B6", line: "#38323F", accent: "#B57EDC", accentInk: "#1E0A33", accent2: "#7CC250", accent2Ink: "#0F2A04", accent2t: "#7CC250", like: "#FF7AA0", repost: "#6AD884", quote: "#BCA3FF", player: "#7CC250", playerInk: "#0F2A04", playerEdge: "#FFFFFF"},
    dark: {bg: "#0F0D12", surface: "#16131A", fg: "#ECE9EF", muted: "#A29BAA", line: "#29242F", accent: "#B57EDC", accentInk: "#1E0A33", accent2: "#7CC250", accent2Ink: "#0F2A04", accent2t: "#7CC250", like: "#FF6F98", repost: "#62D27C", quote: "#B79BFF", player: "#7CC250", playerInk: "#0F2A04", playerEdge: "#FFFFFF"},
  },
  'pride.genderfluid': {
    light: {bg: "#F8F2F8", surface: "#FFFFFF", fg: "#1B121C", muted: "#625664", line: "#EBDDEB", accent: "#A00EB4", accentInk: "#FFFFFF", accent2: "#2F3CBE", accent2Ink: "#FFFFFF", accent2t: "#2F3CBE", like: "#C8283C", repost: "#23813A", quote: "#7A4FD0", player: "#FFD3E2", playerInk: "#6A0838", playEdge: "#E0609A", playerEdgeImg: "linear-gradient(135deg, #FF76A4, #C011D7, #2F3CBE)", tabLine: "linear-gradient(90deg, #FF76A4, #C011D7, #2F3CBE)"},
    dim: {bg: "#1D1622", surface: "#221A28", fg: "#F2EAF4", muted: "#B2A5B6", line: "#3B2F42", accent: "#D86BE8", accentInk: "#2A0433", accent2: "#7D86F0", accent2Ink: "#0A0F40", accent2t: "#7D86F0", like: "#FF6B6B", repost: "#6AD884", quote: "#BCA3FF", player: "#FF76A4", playerInk: "#3A0A1C", playerEdgeImg: "linear-gradient(135deg, #FF76A4, #D86BE8, #7D86F0)", tabLine: "linear-gradient(90deg, #FF76A4, #D86BE8, #7D86F0)"},
    dark: {bg: "#100B13", surface: "#17111B", fg: "#EEE6F0", muted: "#A79AAB", line: "#2C2231", accent: "#D86BE8", accentInk: "#2A0433", accent2: "#7D86F0", accent2Ink: "#0A0F40", accent2t: "#7D86F0", like: "#FF6B6B", repost: "#62D27C", quote: "#B79BFF", player: "#FF76A4", playerInk: "#3A0A1C", playerEdgeImg: "linear-gradient(135deg, #FF76A4, #D86BE8, #7D86F0)", tabLine: "linear-gradient(90deg, #FF76A4, #D86BE8, #7D86F0)"},
  },
  'pride.bigender': {
    light: {bg: "#F6F3F9", surface: "#FFFFFF", fg: "#18141D", muted: "#5E5868", line: "#E5DFEE", accent: "#9A4A78", accentInk: "#FFFFFF", accent2: "#4F63B8", accent2Ink: "#FFFFFF", accent2t: "#4F63B8", like: "#C8283C", repost: "#23813A", quote: "#7A4FD0", player: "#ECE4F5", playerInk: "#3A2A55", playEdge: "#A48FC6"},
    dim: {bg: "#1D1A22", surface: "#221E27", fg: "#EFECF3", muted: "#ADA7B6", line: "#3A3442", accent: "#E5A0C8", accentInk: "#2E0A1E", accent2: "#9AC7E8", accent2Ink: "#0A1E33", accent2t: "#9AC7E8", like: "#FF6B6B", repost: "#6AD884", quote: "#BCA3FF", player: "#D6C7E8", playerInk: "#2A1E40"},
    dark: {bg: "#100E13", surface: "#17141A", fg: "#ECE9EF", muted: "#A29CAA", line: "#2A262F", accent: "#E5A0C8", accentInk: "#2E0A1E", accent2: "#9AC7E8", accent2Ink: "#0A1E33", accent2t: "#9AC7E8", like: "#FF6B6B", repost: "#62D27C", quote: "#B79BFF", player: "#D6C7E8", playerInk: "#2A1E40"},
  },
  'pride.agender': {
    light: {bg: "#F5F6F5", surface: "#FFFFFF", fg: "#151816", muted: "#5A605C", line: "#E2E5E3", accent: "#3F7A10", accentInk: "#FFFFFF", accent2: "#6B7275", accent2Ink: "#FFFFFF", accent2t: "#6B7275", like: "#C4285A", repost: "#23813A", quote: "#7A4FD0", player: "#2A2A2A", playerInk: "#FFFFFF"},
    dim: {bg: "#1C1E1F", surface: "#202325", fg: "#EDEFEF", muted: "#A9AEB0", line: "#36393C", accent: "#B7F684", accentInk: "#1A2A06", accent2: "#BCC4C7", accent2Ink: "#151816", accent2t: "#BCC4C7", like: "#FF7AA0", repost: "#6AD884", quote: "#BCA3FF", player: "#FFFFFF", playerInk: "#151816"},
    dark: {bg: "#0F1011", surface: "#15181A", fg: "#E9EBEC", muted: "#9EA3A5", line: "#282B2D", accent: "#B7F684", accentInk: "#1A2A06", accent2: "#BCC4C7", accent2Ink: "#151816", accent2t: "#BCC4C7", like: "#FF6F98", repost: "#62D27C", quote: "#B79BFF", player: "#FFFFFF", playerInk: "#151816"},
  },
  'pride.intersex': {
    light: {bg: "#FAF7EA", surface: "#FFFFFF", fg: "#1C1A10", muted: "#615C48", line: "#EDE6C9", accent: "#7902AA", accentInk: "#FFFFFF", accent2: "#6A5A00", accent2Ink: "#FFFFFF", accent2t: "#6A5A00", like: "#C4285A", repost: "#23813A", quote: "#7A4FD0", player: "#FFF3A6", playerInk: "#4A3B00", playEdge: "#C9A800", playerEdge: "#7902AA"},
    dim: {bg: "#1F1525", surface: "#24192A", fg: "#F3EAF6", muted: "#B3A4BA", line: "#3E2E47", accent: "#C68AE8", accentInk: "#24062E", accent2: "#FFD800", accent2Ink: "#2A2300", accent2t: "#FFD800", like: "#FF7AA0", repost: "#6AD884", quote: "#BCA3FF", player: "#FFD800", playerInk: "#2A2300", playerEdge: "#C68AE8"},
    dark: {bg: "#110B14", surface: "#18101C", fg: "#EFE6F2", muted: "#A799AE", line: "#2D2133", accent: "#C68AE8", accentInk: "#24062E", accent2: "#FFD800", accent2Ink: "#2A2300", accent2t: "#FFD800", like: "#FF6F98", repost: "#62D27C", quote: "#B79BFF", player: "#FFD800", playerInk: "#2A2300", playerEdge: "#C68AE8"},
  },
  'pride.disability': {
    light: {bg: "#F5F5F5", surface: "#FFFFFF", fg: "#161616", muted: "#5C5C5C", line: "#E3E3E3", accent: "#2C6E9E", accentInk: "#FFFFFF", accent2: "#2E7D4F", accent2Ink: "#FFFFFF", accent2t: "#2E7D4F", like: "#C4285A", repost: "#23813A", quote: "#7A4FD0", player: "#F6D5DA", playerInk: "#6A1F2B", playEdge: "#CF7280", playerEdgeImg: "linear-gradient(135deg, #CF7280, #EEDC82, #7BCF9B, #5FA6D6)", tabLine: "linear-gradient(90deg, #CF7280, #EEDC82, #7BCF9B, #5FA6D6)"},
    dim: {bg: "#1C1D1E", surface: "#1F2123", fg: "#EDEEEF", muted: "#AAACAF", line: "#36383B", accent: "#5FA6D6", accentInk: "#06202F", accent2: "#7BCF9B", accent2Ink: "#0A2A16", accent2t: "#7BCF9B", like: "#FF7AA0", repost: "#6AD884", quote: "#BCA3FF", player: "#CF7280", playerInk: "#2A0A10", playerEdgeImg: "linear-gradient(135deg, #CF7280, #EEDC82, #7BCF9B, #5FA6D6)", tabLine: "linear-gradient(90deg, #CF7280, #EEDC82, #7BCF9B, #5FA6D6)"},
    dark: {bg: "#101112", surface: "#17181A", fg: "#EAEBEC", muted: "#9FA1A4", line: "#2A2B2E", accent: "#5FA6D6", accentInk: "#06202F", accent2: "#7BCF9B", accent2Ink: "#0A2A16", accent2t: "#7BCF9B", like: "#FF6F98", repost: "#62D27C", quote: "#B79BFF", player: "#CF7280", playerInk: "#2A0A10", playerEdgeImg: "linear-gradient(135deg, #CF7280, #EEDC82, #7BCF9B, #5FA6D6)", tabLine: "linear-gradient(90deg, #CF7280, #EEDC82, #7BCF9B, #5FA6D6)"},
  },
  'pride.neurodiversity': {
    light: {bg: "#F6F5F8", surface: "#FFFFFF", fg: "#17151C", muted: "#5D5A66", line: "#E4E2EA", accent: "#5A4BC0", accentInk: "#FFFFFF", accent2: "#00808A", accent2Ink: "#FFFFFF", accent2t: "#006B73", like: "#C8283C", repost: "#23813A", quote: "#7A4FD0", player: "#FFD3E8", playerInk: "#6A0838", playEdge: "#E0609A", playerEdgeImg: "linear-gradient(135deg, #FFD700, #FF8C00, #FF69B4, #6A5ACD, #00CED1)", primaryBg: "#DEDAF7", primaryInk: "#2A1F70", primaryEdge: "#8F84E0", tabLine: "linear-gradient(90deg, #FFD700, #FF8C00, #FF69B4, #6A5ACD, #00CED1)"},
    dim: {bg: "#1B1921", surface: "#1F1C26", fg: "#EFEDF3", muted: "#ACA7B6", line: "#37323F", accent: "#9A8FF0", accentInk: "#140F3A", accent2: "#00CED1", accent2Ink: "#001A1C", accent2t: "#00CED1", like: "#FF6B6B", repost: "#6AD884", quote: "#BCA3FF", player: "#FF69B4", playerInk: "#3A0A22", playerEdgeImg: "linear-gradient(135deg, #FFD700, #FF8C00, #FF69B4, #9A8FF0, #00CED1)", tabLine: "linear-gradient(90deg, #FFD700, #FF8C00, #FF69B4, #9A8FF0, #00CED1)"},
    dark: {bg: "#0F0E12", surface: "#16141A", fg: "#ECEAEF", muted: "#A19DAA", line: "#29262F", accent: "#9A8FF0", accentInk: "#140F3A", accent2: "#00CED1", accent2Ink: "#001A1C", accent2t: "#00CED1", like: "#FF6B6B", repost: "#62D27C", quote: "#B79BFF", player: "#FF69B4", playerInk: "#3A0A22", playerEdgeImg: "linear-gradient(135deg, #FFD700, #FF8C00, #FF69B4, #9A8FF0, #00CED1)", tabLine: "linear-gradient(90deg, #FFD700, #FF8C00, #FF69B4, #9A8FF0, #00CED1)"},
  },
  'nature.ocean': {
    light: {bg: "#EFF7FA", surface: "#FFFFFF", fg: "#0F1B21", muted: "#4D6370", line: "#D6E8EF", accent: "#2A6D91", accentInk: "#FFFFFF", accent2: "#3B8FB0", accent2Ink: "#04161F", accent2t: "#2B6E8C", like: "#C4285A", repost: "#23813A", quote: "#7A4FD0", player: "#D7F0F5", playerInk: "#1D4F66", playEdge: "#62B6CC"},
    dim: {bg: "#14212A", surface: "#1A2A35", fg: "#E6F2F7", muted: "#9DB3C0", line: "#2B4050", accent: "#62B6CC", accentInk: "#04202A", accent2: "#9FD6E2", accent2Ink: "#04202A", accent2t: "#9FD6E2", like: "#FF7AA0", repost: "#6AD884", quote: "#BCA3FF", player: "#D7F0F5", playerInk: "#1D4F66"},
    dark: {bg: "#091218", surface: "#0F1A22", fg: "#E2EEF4", muted: "#92A8B5", line: "#1D2D39", accent: "#62B6CC", accentInk: "#04202A", accent2: "#9FD6E2", accent2Ink: "#04202A", accent2t: "#9FD6E2", like: "#FF6F98", repost: "#62D27C", quote: "#B79BFF", player: "#D7F0F5", playerInk: "#1D4F66"},
  },
  'nature.forest': {
    light: {bg: "#F2F6EE", surface: "#FFFFFF", fg: "#121A13", muted: "#536253", line: "#DDE8D5", accent: "#2F5A3C", accentInk: "#FFFFFF", accent2: "#4F7F52", accent2Ink: "#FFFFFF", accent2t: "#4F7F52", like: "#C4285A", repost: "#23813A", quote: "#7A4FD0", player: "#E3EDD9", playerInk: "#2F5A3C", playEdge: "#7FA872"},
    dim: {bg: "#18201A", surface: "#1E2720", fg: "#EAF2EB", muted: "#A3B4A5", line: "#314034", accent: "#8FB87F", accentInk: "#0F2A12", accent2: "#B5CFA0", accent2Ink: "#0F2A12", accent2t: "#B5CFA0", like: "#FF7AA0", repost: "#6AD884", quote: "#BCA3FF", player: "#E3EDD9", playerInk: "#2F5A3C"},
    dark: {bg: "#0C120D", surface: "#121A14", fg: "#E6EEE7", muted: "#98A99A", line: "#213024", accent: "#8FB87F", accentInk: "#0F2A12", accent2: "#B5CFA0", accent2Ink: "#0F2A12", accent2t: "#B5CFA0", like: "#FF6F98", repost: "#62D27C", quote: "#B79BFF", player: "#E3EDD9", playerInk: "#2F5A3C"},
  },
  'nature.desert': {
    light: {bg: "#FAF4EA", surface: "#FFFFFF", fg: "#1E160F", muted: "#665847", line: "#EEE2CF", accent: "#9C5B3E", accentInk: "#FFFFFF", accent2: "#94592F", accent2Ink: "#FFFFFF", accent2t: "#8E5530", like: "#C4285A", repost: "#23813A", quote: "#7A4FD0", player: "#F7E6C8", playerInk: "#6A3F1C", playEdge: "#DDA46E"},
    dim: {bg: "#221B15", surface: "#29211A", fg: "#F5EDE4", muted: "#B9AA9A", line: "#43372B", accent: "#DDA46E", accentInk: "#2A1606", accent2: "#EDC99A", accent2Ink: "#2A1606", accent2t: "#EDC99A", like: "#FF7AA0", repost: "#6AD884", quote: "#BCA3FF", player: "#F7E6C8", playerInk: "#6A3F1C"},
    dark: {bg: "#120E0A", surface: "#1A1510", fg: "#F1E9DF", muted: "#AC9D8D", line: "#30271E", accent: "#DDA46E", accentInk: "#2A1606", accent2: "#EDC99A", accent2Ink: "#2A1606", accent2t: "#EDC99A", like: "#FF6F98", repost: "#62D27C", quote: "#B79BFF", player: "#F7E6C8", playerInk: "#6A3F1C"},
  },
  'nature.sakura': {
    light: {bg: "#FCF3F5", surface: "#FFFFFF", fg: "#1F1418", muted: "#68565D", line: "#F0DDE3", accent: "#A24E72", accentInk: "#FFFFFF", accent2: "#D06A8E", accent2Ink: "#3A0A20", accent2t: "#A24E72", like: "#C8283C", repost: "#23813A", quote: "#7A4FD0", player: "#FFF1F4", playerInk: "#7A2E50", playEdge: "#E894AE"},
    dim: {bg: "#231A1E", surface: "#2A1F24", fg: "#F7EBEF", muted: "#BCA6AE", line: "#45333A", accent: "#F5B3C6", accentInk: "#3A0A20", accent2: "#FBD5DF", accent2Ink: "#3A0A20", accent2t: "#FBD5DF", like: "#FF6B6B", repost: "#6AD884", quote: "#BCA3FF", player: "#FFF1F4", playerInk: "#7A2E50"},
    dark: {bg: "#130E10", surface: "#1B1417", fg: "#F3E8EC", muted: "#AF9AA2", line: "#33262B", accent: "#F5B3C6", accentInk: "#3A0A20", accent2: "#FBD5DF", accent2Ink: "#3A0A20", accent2t: "#FBD5DF", like: "#FF6B6B", repost: "#62D27C", quote: "#B79BFF", player: "#FFF1F4", playerInk: "#7A2E50"},
  },
  'nature.moss': {
    light: {bg: "#F5F6EC", surface: "#FFFFFF", fg: "#181A10", muted: "#5C604A", line: "#E4E7D2", accent: "#4E6436", accentInk: "#FFFFFF", accent2: "#738A4C", accent2Ink: "#12180A", accent2t: "#5C7039", like: "#C4285A", repost: "#23813A", quote: "#7A4FD0", player: "#E7EBCF", playerInk: "#3F5229", playEdge: "#9BAE6B"},
    dim: {bg: "#1E2017", surface: "#24271C", fg: "#F0F2E6", muted: "#AFB39C", line: "#3B3F2D", accent: "#9BAE6B", accentInk: "#1A2208", accent2: "#C6D09A", accent2Ink: "#1A2208", accent2t: "#C6D09A", like: "#FF7AA0", repost: "#6AD884", quote: "#BCA3FF", player: "#E7EBCF", playerInk: "#3F5229"},
    dark: {bg: "#10110B", surface: "#171911", fg: "#ECEEE2", muted: "#A3A790", line: "#2A2D1F", accent: "#9BAE6B", accentInk: "#1A2208", accent2: "#C6D09A", accent2Ink: "#1A2208", accent2t: "#C6D09A", like: "#FF6F98", repost: "#62D27C", quote: "#B79BFF", player: "#E7EBCF", playerInk: "#3F5229"},
  },
  'seasonal.spring': {
    light: {bg: "#FAF7F3", surface: "#FFFFFF", fg: "#1C1518", muted: "#645A5E", line: "#EDE3E6", accent: "#B8456F", accentInk: "#FFFFFF", accent2: "#437A27", accent2Ink: "#FFFFFF", accent2t: "#437A27", like: "#C8283C", repost: "#23813A", quote: "#7A4FD0", player: "#EDE4F9", playerInk: "#3A2A55", playEdge: "#A48FC6"},
    dim: {bg: "#201B20", surface: "#262027", fg: "#F4EEF3", muted: "#B4A9B3", line: "#3F3540", accent: "#F7B6CF", accentInk: "#3A0A20", accent2: "#BFE6A3", accent2Ink: "#14280A", accent2t: "#BFE6A3", like: "#FF6B6B", repost: "#6AD884", quote: "#BCA3FF", player: "#D9C6F2", playerInk: "#2A1E40"},
    dark: {bg: "#110E11", surface: "#181418", fg: "#F0EAEF", muted: "#A89DA7", line: "#2D262D", accent: "#F7B6CF", accentInk: "#3A0A20", accent2: "#BFE6A3", accent2Ink: "#14280A", accent2t: "#BFE6A3", like: "#FF6B6B", repost: "#62D27C", quote: "#B79BFF", player: "#D9C6F2", playerInk: "#2A1E40"},
  },
  'seasonal.summer': {
    light: {bg: "#FDF6EE", surface: "#FFFFFF", fg: "#1E1510", muted: "#665748", line: "#F1E2D3", accent: "#B4482E", accentInk: "#FFFFFF", accent2: "#2E7BA8", accent2Ink: "#FFFFFF", accent2t: "#2E7BA8", like: "#C4285A", repost: "#23813A", quote: "#7A4FD0", player: "#FFE7B8", playerInk: "#5A3A00", playEdge: "#E0A030"},
    dim: {bg: "#241B16", surface: "#2B211B", fg: "#F7EEE8", muted: "#BBAA9E", line: "#46372D", accent: "#FFA28A", accentInk: "#3A1206", accent2: "#A9D8F2", accent2Ink: "#06202F", accent2t: "#A9D8F2", like: "#FF7AA0", repost: "#6AD884", quote: "#BCA3FF", player: "#FFC870", playerInk: "#3A2500"},
    dark: {bg: "#130E0B", surface: "#1B1511", fg: "#F3EAE3", muted: "#AE9D91", line: "#32271F", accent: "#FFA28A", accentInk: "#3A1206", accent2: "#A9D8F2", accent2Ink: "#06202F", accent2t: "#A9D8F2", like: "#FF6F98", repost: "#62D27C", quote: "#B79BFF", player: "#FFC870", playerInk: "#3A2500"},
  },
  'seasonal.autumn': {
    light: {bg: "#FBF3E8", surface: "#FFFFFF", fg: "#1F150D", muted: "#675544", line: "#EFDFCA", accent: "#A84A1F", accentInk: "#FFFFFF", accent2: "#8A6200", accent2Ink: "#FFFFFF", accent2t: "#8A6200", like: "#C4285A", repost: "#23813A", quote: "#7A4FD0", player: "#9E3B26", playerInk: "#FFFFFF"},
    dim: {bg: "#231912", surface: "#2A1F17", fg: "#F7ECE2", muted: "#BBA796", line: "#463428", accent: "#E9874F", accentInk: "#2A0E02", accent2: "#EBC867", accent2Ink: "#2A2000", accent2t: "#EBC867", like: "#FF7AA0", repost: "#6AD884", quote: "#BCA3FF", player: "#D9775F", playerInk: "#2A0A04"},
    dark: {bg: "#130D09", surface: "#1B130E", fg: "#F3E8DE", muted: "#AE9A88", line: "#33251B", accent: "#E9874F", accentInk: "#2A0E02", accent2: "#EBC867", accent2Ink: "#2A2000", accent2t: "#EBC867", like: "#FF6F98", repost: "#62D27C", quote: "#B79BFF", player: "#D9775F", playerInk: "#2A0A04"},
  },
  'seasonal.winter': {
    light: {bg: "#F1F6FB", surface: "#FFFFFF", fg: "#111A23", muted: "#506172", line: "#DAE5EF", accent: "#2F6A9E", accentInk: "#FFFFFF", accent2: "#5A68B0", accent2Ink: "#FFFFFF", accent2t: "#5A68B0", like: "#C4285A", repost: "#23813A", quote: "#7A4FD0", player: "#EEF5FB", playerInk: "#1F3F5E", playEdge: "#8FB3D6"},
    dim: {bg: "#161E28", surface: "#1C2531", fg: "#ECF2F8", muted: "#A2B0C0", line: "#2E3B4C", accent: "#B8D4EE", accentInk: "#0F2236", accent2: "#DCE3F7", accent2Ink: "#1A2140", accent2t: "#DCE3F7", like: "#FF7AA0", repost: "#6AD884", quote: "#BCA3FF", player: "#FFFFFF", playerInk: "#1F3F5E"},
    dark: {bg: "#0B1018", surface: "#111823", fg: "#E8EEF5", muted: "#97A5B5", line: "#1F2A38", accent: "#B8D4EE", accentInk: "#0F2236", accent2: "#DCE3F7", accent2Ink: "#1A2140", accent2t: "#DCE3F7", like: "#FF6F98", repost: "#62D27C", quote: "#B79BFF", player: "#FFFFFF", playerInk: "#1F3F5E"},
  },
  'skies.dawn': {
    light: {bg: "#FBF6F8", surface: "#FFFFFF", fg: "#181114", muted: "#77686F", line: "#F6ECF1", accent: "#94667C", accentInk: "#FFFFFF", accent2: "#5A6AAE", accent2Ink: "#FFFFFF", accent2t: "#5A6AAE", like: "#C8283C", repost: "#23813A", quote: "#7A4FD0", player: "#FCEFE4", playerInk: "#7B6350", playEdge: "#CFA786"},
    dim: {bg: "#312C34", surface: "#39333D", fg: "#FAF3F6", muted: "#B5A7AE", line: "#534E56", accent: "#CA8FAB", accentInk: "#241A1F", accent2: "#7B88BE", accent2Ink: "#161822", accent2t: "#929DCA", like: "#FF7474", repost: "#6AD884", quote: "#BCA3FF", player: "#F6C7A0", playerInk: "#2C241D"},
    dark: {bg: "#1B191D", surface: "#272329", fg: "#F8F1F5", muted: "#A3929A", line: "#3A373C", accent: "#C88AA8", accentInk: "#24191E", accent2: "#6D7BB7", accent2Ink: "#10111A", accent2t: "#7E8BC0", like: "#FF6B6B", repost: "#62D27C", quote: "#B79BFF", player: "#F6C7A0", playerInk: "#2C241D"},
  },
  'skies.day': {
    light: {bg: "#F6FAFE", surface: "#FFFFFF", fg: "#11181D", muted: "#626E78", line: "#EDF6FC", accent: "#3D76B2", accentInk: "#FFFFFF", accent2: "#3996C1", accent2Ink: "#0A1B23", accent2t: "#2F7C9E", like: "#C4285A", repost: "#23813A", quote: "#7A4FD0", player: "#FBEECD", playerInk: "#7E6429", playEdge: "#D0A643"},
    dim: {bg: "#2A333C", surface: "#313B46", fg: "#F4F9FD", muted: "#A6B2BD", line: "#4C545E", accent: "#75ABE2", accentInk: "#151F29", accent2: "#3FA7D6", accent2Ink: "#0B1E27", accent2t: "#52B0DA", like: "#FF7AA0", repost: "#6AD884", quote: "#BCA3FF", player: "#F2C14E", playerInk: "#2C230E"},
    dark: {bg: "#171C22", surface: "#212830", fg: "#F1F8FD", muted: "#93A2AE", line: "#353B43", accent: "#5194DB", accentInk: "#0F1B27", accent2: "#3FA7D6", accent2Ink: "#0B1E27", accent2t: "#3FA7D6", like: "#FF6F98", repost: "#62D27C", quote: "#B79BFF", player: "#F2C14E", playerInk: "#2C230E"},
  },
  'skies.golden': {
    light: {bg: "#FEF9F4", surface: "#FFFFFF", fg: "#1D160E", muted: "#766959", line: "#FDF4E8", accent: "#9E6929", accentInk: "#FFFFFF", accent2: "#6F8FC4", accent2Ink: "#141A23", accent2t: "#5B75A1", like: "#C4285A", repost: "#23813A", quote: "#7A4FD0", player: "#FFEFD6", playerInk: "#7F6235", playEdge: "#D6A55A"},
    dim: {bg: "#36322E", surface: "#3F3A35", fg: "#FEF8F1", muted: "#BEAF9F", line: "#58544F", accent: "#E89A3C", accentInk: "#2A1C0B", accent2: "#7291C5", accent2Ink: "#151A23", accent2t: "#8FA8D1", like: "#FF7DA2", repost: "#6AD884", quote: "#BCA3FF", player: "#FFC56B", playerInk: "#2E2313"},
    dark: {bg: "#1E1B19", surface: "#2B2724", fg: "#FDF6EE", muted: "#AF9F8B", line: "#3E3A38", accent: "#E89A3C", accentInk: "#2A1C0B", accent2: "#6F8FC4", accent2Ink: "#141A23", accent2t: "#7291C5", like: "#FF6F98", repost: "#62D27C", quote: "#B79BFF", player: "#FFC56B", playerInk: "#2E2313"},
  },
  'skies.dusk': {
    light: {bg: "#F9F2F5", surface: "#FFFFFF", fg: "#150B0F", muted: "#7B666D", line: "#F2E5EA", accent: "#A86141", accentInk: "#FFFFFF", accent2: "#A95A79", accent2Ink: "#FFFFFF", accent2t: "#A95A79", like: "#C8283C", repost: "#23813A", quote: "#7A4FD0", player: "#DADDF0", playerInk: "#535B88", playEdge: "#7A86C8"},
    dim: {bg: "#2E272F", surface: "#362D37", fg: "#F7EFF2", muted: "#B19EA6", line: "#504851", accent: "#F08A5D", accentInk: "#2B1911", accent2: "#B86E8B", accent2Ink: "#211419", accent2t: "#C588A0", like: "#FF6B6B", repost: "#6AD884", quote: "#BCA3FF", player: "#7A86C8", playerInk: "#161824"},
    dark: {bg: "#1A151A", surface: "#251E25", fg: "#F6ECF0", muted: "#A18B93", line: "#393239", accent: "#F08A5D", accentInk: "#2B1911", accent2: "#B36483", accent2Ink: "#160D11", accent2t: "#BB7590", like: "#FF6B6B", repost: "#62D27C", quote: "#B79BFF", player: "#7A86C8", playerInk: "#161824"},
  },
  'skies.twilight': {
    light: {bg: "#EFF0F4", surface: "#FFFFFF", fg: "#07080F", muted: "#5F6171", line: "#DFE0EA", accent: "#8768A3", accentInk: "#FFFFFF", accent2: "#B17DAD", accent2Ink: "#20171F", accent2t: "#92678E", like: "#C4285A", repost: "#23813A", quote: "#7A4FD0", player: "#D1D3EB", playerInk: "#4A5097", playEdge: "#5A62B8"},
    dim: {bg: "#20232E", surface: "#252936", fg: "#EBECF2", muted: "#9B9DA9", line: "#414550", accent: "#A188B8", accentInk: "#1D1821", accent2: "#C58BC0", accent2Ink: "#231923", accent2t: "#C58BC0", like: "#FF7AA0", repost: "#6AD884", quote: "#BCA3FF", player: "#7178C2", playerInk: "#10111B"},
    dark: {bg: "#12131A", surface: "#191B25", fg: "#E7E8EF", muted: "#898A98", line: "#2E3039", accent: "#9679AF", accentInk: "#1B1620", accent2: "#C58BC0", accent2Ink: "#231923", accent2t: "#C58BC0", like: "#FF6F98", repost: "#62D27C", quote: "#B79BFF", player: "#5D65B9", playerInk: "#FFFFFF"},
  },
  'skies.night': {
    light: {bg: "#EDEEF1", surface: "#FFFFFF", fg: "#030509", muted: "#575B65", line: "#DBDDE3", accent: "#4F76B0", accentInk: "#FFFFFF", accent2: "#858D9E", accent2Ink: "#18191C", accent2t: "#6D7482", like: "#C4285A", repost: "#23813A", quote: "#7A4FD0", player: "#F9FAFF", playerInk: "#6B6D75", playEdge: "#A7ABB8"},
    dim: {bg: "#1C2129", surface: "#212630", fg: "#E8EAED", muted: "#9598A0", line: "#3E424B", accent: "#6790CC", accentInk: "#131A25", accent2: "#C9D6F0", accent2Ink: "#24272B", accent2t: "#C9D6F0", like: "#FF7AA0", repost: "#6AD884", quote: "#BCA3FF", player: "#E8EEFF", playerInk: "#2A2B2E"},
    dark: {bg: "#0F1216", surface: "#161920", fg: "#E4E5EA", muted: "#878A93", line: "#2B2E34", accent: "#5A86C8", accentInk: "#101824", accent2: "#C9D6F0", accent2Ink: "#24272B", accent2t: "#C9D6F0", like: "#FF6F98", repost: "#62D27C", quote: "#B79BFF", player: "#E8EEFF", playerInk: "#2A2B2E"},
  },
  'skies.aurora': {
    light: {bg: "#EBEEEF", surface: "#FFFFFF", fg: "#010507", muted: "#525B5F", line: "#D8DDDF", accent: "#1E7F58", accentInk: "#FFFFFF", accent2: "#8A5CFF", accent2Ink: "#110C1F", accent2t: "#8256F0", like: "#C4285A", repost: "#23813A", quote: "#7A4FD0", player: "#C4F3F9", playerInk: "#166E79", playEdge: "#27BFD1", playerEdgeImg: "linear-gradient(135deg, #3DFFB0, #2BD4E8, #8A5CFF)", tabLine: "linear-gradient(90deg, #3DFFB0, #2BD4E8, #8A5CFF)"},
    dim: {bg: "#1B2127", surface: "#1F262D", fg: "#E7EAEB", muted: "#91989B", line: "#3C4248", accent: "#3DFFB0", accentInk: "#0B2E20", accent2: "#8A5CFF", accent2Ink: "#110C1F", accent2t: "#9D76FF", like: "#FF7AA0", repost: "#6AD884", quote: "#BCA3FF", player: "#2BD4E8", playerInk: "#08262A", playerEdgeImg: "linear-gradient(135deg, #3DFFB0, #2BD4E8, #8A5CFF)", tabLine: "linear-gradient(90deg, #3DFFB0, #2BD4E8, #8A5CFF)"},
    dark: {bg: "#0E1215", surface: "#14191E", fg: "#E2E5E7", muted: "#828A8E", line: "#292E32", accent: "#3DFFB0", accentInk: "#0B2E20", accent2: "#8A5CFF", accent2Ink: "#110C1F", accent2t: "#9166FF", like: "#FF6F98", repost: "#62D27C", quote: "#B79BFF", player: "#2BD4E8", playerInk: "#08262A", playerEdgeImg: "linear-gradient(135deg, #3DFFB0, #2BD4E8, #8A5CFF)", tabLine: "linear-gradient(90deg, #3DFFB0, #2BD4E8, #8A5CFF)"},
  },
  'space.nebula': {
    light: {bg: "#EEECF1", surface: "#FFFFFF", fg: "#05020A", muted: "#5B5466", line: "#DDD9E3", accent: "#B03A6E", accentInk: "#FFFFFF", accent2: "#3D7BD0", accent2Ink: "#060C15", accent2t: "#3974C4", like: "#C8283C", repost: "#23813A", quote: "#7A4FD0", player: "#E3D1F0", playerInk: "#724494", playEdge: "#9A5CC8", playerEdgeImg: "linear-gradient(135deg, #9A5CC8, #B03A6E, #3D7BD0)", tabLine: "linear-gradient(90deg, #9A5CC8, #B03A6E, #3D7BD0)"},
    dim: {bg: "#1E1D29", surface: "#232230", fg: "#EAE7EE", muted: "#9893A0", line: "#403F4B", accent: "#C67197", accentInk: "#24141B", accent2: "#3D7BD0", accent2Ink: "#060C15", accent2t: "#588DD7", like: "#FF6B6B", repost: "#6AD884", quote: "#BCA3FF", player: "#9E63CA", playerInk: "#150D1B", playerEdgeImg: "linear-gradient(135deg, #9A5CC8, #B54677, #3D7BD0)", tabLine: "linear-gradient(90deg, #9A5CC8, #B54677, #3D7BD0)"},
    dark: {bg: "#101016", surface: "#171720", fg: "#E5E3EA", muted: "#8D8796", line: "#2C2C34", accent: "#C1658E", accentInk: "#23121A", accent2: "#3D7BD0", accent2Ink: "#060C15", accent2t: "#4983D3", like: "#FF6B6B", repost: "#62D27C", quote: "#B79BFF", player: "#9E63CA", playerInk: "#150D1B", playerEdgeImg: "linear-gradient(135deg, #9A5CC8, #B03A6E, #3D7BD0)", tabLine: "linear-gradient(90deg, #9A5CC8, #B03A6E, #3D7BD0)"},
  },
  'space.galaxy': {
    light: {bg: "#EDEEF2", surface: "#FFFFFF", fg: "#03050B", muted: "#575B68", line: "#DBDDE5", accent: "#7869BB", accentInk: "#FFFFFF", accent2: "#4A62D0", accent2Ink: "#FFFFFF", accent2t: "#4A62D0", like: "#C4285A", repost: "#23813A", quote: "#7A4FD0", player: "#F0EDFC", playerInk: "#69647F", playEdge: "#B1A9D8"},
    dim: {bg: "#1C212B", surface: "#212632", fg: "#E8EAEF", muted: "#9498A2", line: "#3E424D", accent: "#9382DB", accentInk: "#1A1727", accent2: "#6075D6", accent2Ink: "#0B0D19", accent2t: "#798BDC", like: "#FF7AA0", repost: "#6AD884", quote: "#BCA3FF", player: "#C9C0F5", playerInk: "#24232C"},
    dark: {bg: "#0F1217", surface: "#161921", fg: "#E4E5EB", muted: "#878A95", line: "#2B2E35", accent: "#8C7AD9", accentInk: "#191627", accent2: "#5168D2", accent2Ink: "#FFFFFF", accent2t: "#6B7ED8", like: "#FF6F98", repost: "#62D27C", quote: "#B79BFF", player: "#C9C0F5", playerInk: "#24232C"},
  },
  'space.starfield': {
    light: {bg: "#ECECED", surface: "#FFFFFF", fg: "#010204", muted: "#535459", line: "#D8D9DC", accent: "#5870B8", accentInk: "#FFFFFF", accent2: "#2F4FB0", accent2Ink: "#FFFFFF", accent2t: "#2F4FB0", like: "#C4285A", repost: "#23813A", quote: "#7A4FD0", player: "#2A4699", playerInk: "#FFFFFF"},
    dim: {bg: "#1B1D24", surface: "#1F222A", fg: "#E7E7E9", muted: "#949599", line: "#3C3F46", accent: "#7A9CFF", accentInk: "#161C2E", accent2: "#2F4FB0", accent2Ink: "#FFFFFF", accent2t: "#768BCB", like: "#FF7AA0", repost: "#6AD884", quote: "#BCA3FF", player: "#2A4699", playerInk: "#FFFFFF"},
    dark: {bg: "#0E0F14", surface: "#14161C", fg: "#E2E2E5", muted: "#86878B", line: "#292B30", accent: "#7A9CFF", accentInk: "#161C2E", accent2: "#2F4FB0", accent2Ink: "#FFFFFF", accent2t: "#6980C6", like: "#FF6F98", repost: "#62D27C", quote: "#B79BFF", player: "#2A4699", playerInk: "#FFFFFF"},
  },
  'gems.amethyst': {
    light: {bg: "#F5F1F9", surface: "#FFFFFF", fg: "#0F0916", muted: "#726582", line: "#EAE3F3", accent: "#7E4FB5", accentInk: "#FFFFFF", accent2: "#B06AD0", accent2Ink: "#201325", accent2t: "#975BB3", like: "#C4285A", repost: "#23813A", quote: "#7A4FD0", player: "#F2EAFF", playerInk: "#6D5E85", playEdge: "#BDA2E6"},
    dim: {bg: "#282535", surface: "#2F2B3E", fg: "#F2EDF8", muted: "#A89DB5", line: "#4A4757", accent: "#AA8BCE", accentInk: "#1F1925", accent2: "#B06AD0", accent2Ink: "#201325", accent2t: "#BB7FD7", like: "#FF7AA0", repost: "#6AD884", quote: "#BCA3FF", player: "#D2B4FF", playerInk: "#26202E"},
    dark: {bg: "#16141D", surface: "#201D2A", fg: "#F0EAF6", muted: "#9689A4", line: "#34313D", accent: "#9D79C7", accentInk: "#1C1624", accent2: "#B06AD0", accent2Ink: "#201325", accent2t: "#B26DD1", like: "#FF6F98", repost: "#62D27C", quote: "#B79BFF", player: "#D2B4FF", playerInk: "#26202E"},
  },
  'gems.emerald': {
    light: {bg: "#EDF5F2", surface: "#FFFFFF", fg: "#04100B", muted: "#567266", line: "#DBEBE4", accent: "#1E8558", accentInk: "#FFFFFF", accent2: "#2C9D91", accent2Ink: "#081C1A", accent2t: "#258278", like: "#C4285A", repost: "#23813A", quote: "#7A4FD0", player: "#DFF7EA", playerInk: "#47715A", playEdge: "#74BA94"},
    dim: {bg: "#1C2B2A", surface: "#213231", fg: "#E9F3EE", muted: "#8FA79D", line: "#3E4D4C", accent: "#5DA787", accentInk: "#111E18", accent2: "#2FA79A", accent2Ink: "#081E1C", accent2t: "#33A99C", like: "#FF7AA0", repost: "#6AD884", quote: "#BCA3FF", player: "#8EE3B4", playerInk: "#1A2920"},
    dark: {bg: "#0F1817", surface: "#162221", fg: "#E4F0EB", muted: "#7A9589", line: "#2B3635", accent: "#429973", accentInk: "#0C1C15", accent2: "#2FA79A", accent2Ink: "#081E1C", accent2t: "#2FA79A", like: "#FF6F98", repost: "#62D27C", quote: "#B79BFF", player: "#8EE3B4", playerInk: "#1A2920"},
  },
  'gems.sapphire': {
    light: {bg: "#EDF1F9", surface: "#FFFFFF", fg: "#040A15", muted: "#596681", line: "#DCE3F3", accent: "#2253B2", accentInk: "#FFFFFF", accent2: "#4C82E0", accent2Ink: "#0E1728", accent2t: "#4372C5", like: "#C4285A", repost: "#23813A", quote: "#7A4FD0", player: "#DFE9FF", playerInk: "#4F648F", playEdge: "#8AAEFA"},
    dim: {bg: "#1D2535", surface: "#222B3E", fg: "#E9EEF7", muted: "#939EB4", line: "#3F4757", accent: "#7694CF", accentInk: "#151B25", accent2: "#4C82E0", accent2Ink: "#0E1728", accent2t: "#6594E4", like: "#FF7AA0", repost: "#6AD884", quote: "#BCA3FF", player: "#8DB2FF", playerInk: "#19202E"},
    dark: {bg: "#0F141D", surface: "#161D2A", fg: "#E4EAF6", muted: "#808DA5", line: "#2B313D", accent: "#6487C9", accentInk: "#121824", accent2: "#4C82E0", accent2Ink: "#0E1728", accent2t: "#5085E1", like: "#FF6F98", repost: "#62D27C", quote: "#B79BFF", player: "#8DB2FF", playerInk: "#19202E"},
  },
  'gems.rosequartz': {
    light: {bg: "#FDFAFB", surface: "#FFFFFF", fg: "#1C1718", muted: "#746A6C", line: "#FCF4F6", accent: "#9F6272", accentInk: "#FFFFFF", accent2: "#9489A9", accent2Ink: "#1B191E", accent2t: "#787089", like: "#C8283C", repost: "#23813A", quote: "#7A4FD0", player: "#FCF0F3", playerInk: "#796469", playEdge: "#C7A5AD"},
    dim: {bg: "#353238", surface: "#3E3A41", fg: "#FDF8F9", muted: "#BAAFB2", line: "#57545A", accent: "#D397A8", accentInk: "#261B1E", accent2: "#9A8FB0", accent2Ink: "#1C1A20", accent2t: "#ACA3BE", like: "#FF8383", repost: "#6AD884", quote: "#BCA3FF", player: "#F3C9D3", playerInk: "#2C2426"},
    dark: {bg: "#1D1C1F", surface: "#2A282C", fg: "#FDF7F8", muted: "#ADA0A3", line: "#3D3B3F", accent: "#C87D91", accentInk: "#24171A", accent2: "#9A8FB0", accent2Ink: "#1C1A20", accent2t: "#9A8FB0", like: "#FF6B6B", repost: "#62D27C", quote: "#B79BFF", player: "#F3C9D3", playerInk: "#2C2426"},
  },
  'gems.opal': {
    light: {bg: "#FBF9FF", surface: "#FFFFFF", fg: "#18161F", muted: "#6C6979", line: "#F6F4FF", accent: "#7B66BA", accentInk: "#FFFFFF", accent2: "#449E92", accent2Ink: "#0C1C1A", accent2t: "#367D74", like: "#C8283C", repost: "#23813A", quote: "#7A4FD0", player: "#FFEEF5", playerInk: "#7F626D", playEdge: "#D1A1B3", playerEdgeImg: "linear-gradient(135deg, #FFC4DA, #C9BAFF, #A4EBE2, #FFF0B8)", tabLine: "linear-gradient(90deg, #FFC4DA, #C9BAFF, #A4EBE2, #FFF0B8)"},
    dim: {bg: "#31323F", surface: "#393A49", fg: "#FAF8FF", muted: "#B3B0C0", line: "#535461", accent: "#B09CED", accentInk: "#201C2B", accent2: "#4FB8AA", accent2Ink: "#0E211F", accent2t: "#4FB8AA", like: "#FF8080", repost: "#6AD884", quote: "#BCA3FF", player: "#FFC4DA", playerInk: "#2E2327", playerEdgeImg: "linear-gradient(135deg, #FFC4DA, #C9BAFF, #A4EBE2, #FFF0B8)", tabLine: "linear-gradient(90deg, #FFC4DA, #C9BAFF, #A4EBE2, #FFF0B8)"},
    dark: {bg: "#1B1B23", surface: "#272732", fg: "#F9F7FF", muted: "#A49FB3", line: "#3A3A44", accent: "#9A80E8", accentInk: "#1C172A", accent2: "#4FB8AA", accent2Ink: "#0E211F", accent2t: "#4FB8AA", like: "#FF6B6B", repost: "#62D27C", quote: "#B79BFF", player: "#FFC4DA", playerInk: "#2E2327", playerEdgeImg: "linear-gradient(135deg, #FFC4DA, #C9BAFF, #A4EBE2, #FFF0B8)", tabLine: "linear-gradient(90deg, #FFC4DA, #C9BAFF, #A4EBE2, #FFF0B8)"},
  },
  'gems.oilslick': {
    light: {bg: "#ECECEE", surface: "#FFFFFF", fg: "#030205", muted: "#56555B", line: "#DAD9DD", accent: "#1C817F", accentInk: "#FFFFFF", accent2: "#B0358C", accent2Ink: "#FFFFFF", accent2t: "#B0358C", like: "#C8283C", repost: "#23813A", quote: "#7A4FD0", player: "#E7DEC0", playerInk: "#6F5A14", playEdge: "#A8891E", playerEdgeImg: "linear-gradient(135deg, #B0358C, #4A2E9E, #1E8C8A, #A8891E)", tabLine: "linear-gradient(90deg, #B0358C, #4A2E9E, #1E8C8A, #A8891E)"},
    dim: {bg: "#1C1E25", surface: "#20232B", fg: "#E8E8EA", muted: "#96959B", line: "#3D4047", accent: "#399A98", accentInk: "#0A1C1B", accent2: "#BE58A0", accent2Ink: "#190C15", accent2t: "#C66EAC", like: "#FF6B6B", repost: "#6AD884", quote: "#BCA3FF", player: "#A8891E", playerInk: "#1E1905", playerEdgeImg: "linear-gradient(135deg, #B54193, #7560B5, #1E8C8A, #A8891E)", tabLine: "linear-gradient(90deg, #B54193, #7560B5, #1E8C8A, #A8891E)"},
    dark: {bg: "#0F1014", surface: "#15171D", fg: "#E3E3E6", muted: "#89888D", line: "#2A2C31", accent: "#27918F", accentInk: "#071A1A", accent2: "#B54193", accent2Ink: "#FFFFFF", accent2t: "#C161A5", like: "#FF6B6B", repost: "#62D27C", quote: "#B79BFF", player: "#A8891E", playerInk: "#1E1905", playerEdgeImg: "linear-gradient(135deg, #B0358C, #6E58B1, #1E8C8A, #A8891E)", tabLine: "linear-gradient(90deg, #B0358C, #6E58B1, #1E8C8A, #A8891E)"},
  },
  'gems.holographic': {
    light: {bg: "#FAF8FF", surface: "#FFFFFF", fg: "#17131F", muted: "#6F697F", line: "#F4F0FF", accent: "#7B62CC", accentInk: "#FFFFFF", accent2: "#259DAD", accent2Ink: "#071C1F", accent2t: "#1D7D8A", like: "#C8283C", repost: "#23813A", quote: "#7A4FD0", player: "#FFE4F8", playerInk: "#8A557C", playEdge: "#EB90D4", playerEdgeImg: "linear-gradient(135deg, #FF9DE6, #BCA2FF, #8CEFFF, #9DFFC8, #FFF29E)", tabLine: "linear-gradient(90deg, #FF9DE6, #BCA2FF, #8CEFFF, #9DFFC8, #FFF29E)"},
    dim: {bg: "#302F3F", surface: "#383749", fg: "#F8F6FF", muted: "#B3ACC2", line: "#525161", accent: "#AC93FF", accentInk: "#1F1A2E", accent2: "#2EC4D8", accent2Ink: "#082327", accent2t: "#2EC4D8", like: "#FF7D7D", repost: "#6AD884", quote: "#BCA3FF", player: "#FF9DE6", playerInk: "#2E1C29", playerEdgeImg: "linear-gradient(135deg, #FF9DE6, #BCA2FF, #8CEFFF, #9DFFC8, #FFF29E)", tabLine: "linear-gradient(90deg, #FF9DE6, #BCA2FF, #8CEFFF, #9DFFC8, #FFF29E)"},
    dark: {bg: "#1B1A23", surface: "#262532", fg: "#F7F4FF", muted: "#A099B3", line: "#3A3944", accent: "#9A7BFF", accentInk: "#1C162E", accent2: "#2EC4D8", accent2Ink: "#082327", accent2t: "#2EC4D8", like: "#FF6B6B", repost: "#62D27C", quote: "#B79BFF", player: "#FF9DE6", playerInk: "#2E1C29", playerEdgeImg: "linear-gradient(135deg, #FF9DE6, #BCA2FF, #8CEFFF, #9DFFC8, #FFF29E)", tabLine: "linear-gradient(90deg, #FF9DE6, #BCA2FF, #8CEFFF, #9DFFC8, #FFF29E)"},
  },
  'materials.paper': {
    light: {bg: "#FEFDFC", surface: "#FFFFFF", fg: "#1D1C1A", muted: "#6C6B68", line: "#FCFBF9", accent: "#8A6A4A", accentInk: "#FFFFFF", accent2: "#AC875E", accent2Ink: "#1F1811", accent2t: "#8D6E4D", like: "#C4285A", repost: "#23813A", quote: "#7A4FD0", player: "#F0E5DA", playerInk: "#755E47", playEdge: "#C9A27A"},
    dim: {bg: "#36373A", surface: "#3F4044", fg: "#FDFDFB", muted: "#BBB9B6", line: "#58595C", accent: "#BDAC9A", accentInk: "#221F1C", accent2: "#B5916A", accent2Ink: "#211A13", accent2t: "#C5A889", like: "#FF8AAB", repost: "#6AD884", quote: "#BCA3FF", player: "#C9A27A", playerInk: "#241D16"},
    dark: {bg: "#1E1F20", surface: "#2B2C2E", fg: "#FDFCFB", muted: "#AEACA8", line: "#3E3F41", accent: "#A89179", accentInk: "#1E1A16", accent2: "#B08A60", accent2Ink: "#201911", accent2t: "#B38F66", like: "#FF6F98", repost: "#62D27C", quote: "#B79BFF", player: "#C9A27A", playerInk: "#241D16"},
  },
  'materials.glass': {
    light: {bg: "#FBFDFF", surface: "#FFFFFF", fg: "#191B1F", muted: "#686C73", line: "#F7FAFF", accent: "#4F76B0", accentInk: "#FFFFFF", accent2: "#429B94", accent2Ink: "#0C1C1B", accent2t: "#367D78", like: "#C4285A", repost: "#23813A", quote: "#7A4FD0", player: "#EBE7FB", playerInk: "#665E86", playEdge: "#B3A5EB"},
    dim: {bg: "#32363F", surface: "#3A3F49", fg: "#FAFCFF", muted: "#B3B8BF", line: "#545861", accent: "#8FADDA", accentInk: "#1A1F27", accent2: "#4FB8B0", accent2Ink: "#0E2120", accent2t: "#56BBB3", like: "#FF85A8", repost: "#6AD884", quote: "#BCA3FF", player: "#B7A8F0", playerInk: "#211E2B"},
    dark: {bg: "#1C1E23", surface: "#282B32", fg: "#F9FBFF", muted: "#A5AAB3", line: "#3B3E44", accent: "#6E95CF", accentInk: "#141B25", accent2: "#4FB8B0", accent2Ink: "#0E2120", accent2t: "#4FB8B0", like: "#FF6F98", repost: "#62D27C", quote: "#B79BFF", player: "#B7A8F0", playerInk: "#211E2B"},
  },
  'materials.granite': {
    light: {bg: "#FAFAFB", surface: "#FFFFFF", fg: "#171819", muted: "#6A6B6E", line: "#F5F6F7", accent: "#5A6578", accentInk: "#FFFFFF", accent2: "#8A7E72", accent2Ink: "#171513", accent2t: "#7C7167", like: "#C4285A", repost: "#23813A", quote: "#7A4FD0", player: "#E3E6EB", playerInk: "#5C626E", playEdge: "#9AA4B8"},
    dim: {bg: "#303339", surface: "#383B42", fg: "#F9F9FA", muted: "#AFB1B3", line: "#52545B", accent: "#A3A9B3", accentInk: "#1D1E20", accent2: "#9A9086", accent2Ink: "#1C1A18", accent2t: "#ADA59C", like: "#FF7DA2", repost: "#6AD884", quote: "#BCA3FF", player: "#9AA4B8", playerInk: "#1C1E21"},
    dark: {bg: "#1B1C20", surface: "#26282D", fg: "#F7F8F9", muted: "#A1A2A5", line: "#3A3B40", accent: "#8C93A1", accentInk: "#191A1D", accent2: "#8A7E72", accent2Ink: "#171513", accent2t: "#9A9086", like: "#FF6F98", repost: "#62D27C", quote: "#B79BFF", player: "#9AA4B8", playerInk: "#1C1E21"},
  },
  'materials.fabric': {
    light: {bg: "#FDFCFB", surface: "#FFFFFF", fg: "#1C1A18", muted: "#6D6A67", line: "#FBF9F7", accent: "#906C5E", accentInk: "#FFFFFF", accent2: "#7E8460", accent2Ink: "#161710", accent2t: "#717756", like: "#C8283C", repost: "#23813A", quote: "#7A4FD0", player: "#F0EAE5", playerInk: "#6D6158", playEdge: "#BDA899"},
    dim: {bg: "#343539", surface: "#3D3E42", fg: "#FDFBFA", muted: "#B9B5B2", line: "#56575B", accent: "#C0A69B", accentInk: "#231E1C", accent2: "#939879", accent2Ink: "#1A1B16", accent2t: "#AAAE96", like: "#FF8989", repost: "#6AD884", quote: "#BCA3FF", player: "#C9B3A3", playerInk: "#24201D"},
    dark: {bg: "#1D1D20", surface: "#2A2A2D", fg: "#FCFAF9", muted: "#ACA7A4", line: "#3D3D40", accent: "#AD8B7D", accentInk: "#1F1917", accent2: "#7E8460", accent2Ink: "#161710", accent2t: "#939879", like: "#FF6B6B", repost: "#62D27C", quote: "#B79BFF", player: "#C9B3A3", playerInk: "#24201D"},
  },
  'materials.clay': {
    light: {bg: "#FDFAF9", surface: "#FFFFFF", fg: "#1C1815", muted: "#736B67", line: "#FBF6F3", accent: "#A96047", accentInk: "#FFFFFF", accent2: "#8A6A5A", accent2Ink: "#FFFFFF", accent2t: "#8A6A5A", like: "#C4285A", repost: "#23813A", quote: "#7A4FD0", player: "#F5E9E5", playerInk: "#776057", playEdge: "#CBA494"},
    dim: {bg: "#343335", surface: "#3D3B3E", fg: "#FDF9F7", muted: "#B9B1AC", line: "#565457", accent: "#CE9F8F", accentInk: "#251D1A", accent2: "#A68E82", accent2Ink: "#1E1A17", accent2t: "#B9A69C", like: "#FF7FA4", repost: "#6AD884", quote: "#BCA3FF", player: "#DDB2A1", playerInk: "#28201D"},
    dark: {bg: "#1D1C1D", surface: "#2A282A", fg: "#FCF8F6", muted: "#ACA29D", line: "#3D3B3D", accent: "#C0836E", accentInk: "#231814", accent2: "#937667", accent2Ink: "#110E0D", accent2t: "#A68E82", like: "#FF6F98", repost: "#62D27C", quote: "#B79BFF", player: "#DDB2A1", playerInk: "#28201D"},
  },
  'materials.fog': {
    light: {bg: "#FDFDFE", surface: "#FFFFFF", fg: "#1B1C1D", muted: "#6A6B6C", line: "#FBFBFC", accent: "#667586", accentInk: "#FFFFFF", accent2: "#8291A2", accent2Ink: "#171A1D", accent2t: "#697583", like: "#C4285A", repost: "#23813A", quote: "#7A4FD0", player: "#EBEEF2", playerInk: "#60666C", playEdge: "#A2ACB7"},
    dim: {bg: "#34373C", surface: "#3D4046", fg: "#FCFDFD", muted: "#B7B8BA", line: "#56595E", accent: "#A6AFBA", accentInk: "#1E2021", accent2: "#8A9AAC", accent2Ink: "#191C1F", accent2t: "#A1AEBD", like: "#FF87AA", repost: "#6AD884", quote: "#BCA3FF", player: "#B8C4D0", playerInk: "#212325"},
    dark: {bg: "#1D1F22", surface: "#2A2C30", fg: "#FCFCFD", muted: "#ABADAE", line: "#3D3F43", accent: "#8B97A5", accentInk: "#191B1E", accent2: "#8A9AAC", accent2Ink: "#191C1F", accent2t: "#8A9AAC", like: "#FF6F98", repost: "#62D27C", quote: "#B79BFF", player: "#B8C4D0", playerInk: "#212325"},
  },
  'materials.inkwash': {
    light: {bg: "#FBFCFD", surface: "#FFFFFF", fg: "#181A1C", muted: "#6A6C70", line: "#F7F9FB", accent: "#3A5A8C", accentInk: "#FFFFFF", accent2: "#6A86AC", accent2Ink: "#13181F", accent2t: "#5D7697", like: "#C4285A", repost: "#23813A", quote: "#7A4FD0", player: "#EBEFF5", playerInk: "#606771", playEdge: "#A2AEC0"},
    dim: {bg: "#32353B", surface: "#3A3E45", fg: "#FAFBFD", muted: "#B2B5B9", line: "#54575D", accent: "#9DADC6", accentInk: "#1C1F24", accent2: "#7F97B8", accent2Ink: "#171B21", accent2t: "#9AADC7", like: "#FF82A6", repost: "#6AD884", quote: "#BCA3FF", player: "#B8C6DA", playerInk: "#212427"},
    dark: {bg: "#1B1D22", surface: "#272A30", fg: "#F9FAFC", muted: "#A4A7AC", line: "#3A3D43", accent: "#8195B5", accentInk: "#171B21", accent2: "#6A86AC", accent2Ink: "#13181F", accent2t: "#7C95B6", like: "#FF6F98", repost: "#62D27C", quote: "#B79BFF", player: "#B8C6DA", playerInk: "#212427"},
  },
  'calm.hush': {
    light: {bg: "#FCFCFC", surface: "#FFFFFF", fg: "#1B1A1A", muted: "#6C6B6A", line: "#FAF9F8", accent: "#7A746C", accentInk: "#FFFFFF", accent2: "#9A8E80", accent2Ink: "#1C1A17", accent2t: "#7B7266", like: "#C4285A", repost: "#23813A", quote: "#7A4FD0", player: "#F0EEEB", playerInk: "#696560", playEdge: "#B1ABA2"},
    dim: {bg: "#34353A", surface: "#3C3E43", fg: "#FCFBFB", muted: "#B7B6B5", line: "#55575B", accent: "#AFACA7", accentInk: "#201F1E", accent2: "#9E9385", accent2Ink: "#1C1A18", accent2t: "#B2A99E", like: "#FF85A8", repost: "#6AD884", quote: "#BCA3FF", player: "#C9C2B8", playerInk: "#242321"},
    dark: {bg: "#1D1E20", surface: "#292B2E", fg: "#FBFBFA", muted: "#AAA9A7", line: "#3C3E41", accent: "#97938C", accentInk: "#1B1A19", accent2: "#9A8E80", accent2Ink: "#1C1A17", accent2t: "#9E9385", like: "#FF6F98", repost: "#62D27C", quote: "#B79BFF", player: "#C9C2B8", playerInk: "#242321"},
  },
  'calm.sand': {
    light: {bg: "#FCFCFB", surface: "#FFFFFF", fg: "#1B1A19", muted: "#6B6A68", line: "#FAF9F7", accent: "#817056", accentInk: "#FFFFFF", accent2: "#A18A6C", accent2Ink: "#1D1913", accent2t: "#837057", like: "#C4285A", repost: "#23813A", quote: "#7A4FD0", player: "#F4F0E9", playerInk: "#6C6558", playEdge: "#B5AB94"},
    dim: {bg: "#343539", surface: "#3C3E42", fg: "#FCFBFA", muted: "#B7B5B2", line: "#55575B", accent: "#B5AA98", accentInk: "#211F1B", accent2: "#A89070", accent2Ink: "#1E1A14", accent2t: "#BBA88F", like: "#FF85A8", repost: "#6AD884", quote: "#BCA3FF", player: "#D8CBB0", playerInk: "#272520"},
    dark: {bg: "#1D1D20", surface: "#292A2D", fg: "#FBFAF9", muted: "#A9A8A5", line: "#3C3D40", accent: "#A1927B", accentInk: "#1D1A16", accent2: "#A89070", accent2Ink: "#1E1A14", accent2t: "#A89070", like: "#FF6F98", repost: "#62D27C", quote: "#B79BFF", player: "#D8CBB0", playerInk: "#272520"},
  },
  'calm.sage': {
    light: {bg: "#FBFCFB", surface: "#FFFFFF", fg: "#191A19", muted: "#6C6D6B", line: "#F8F9F7", accent: "#687860", accentInk: "#FFFFFF", accent2: "#849479", accent2Ink: "#181B16", accent2t: "#6C7862", like: "#C4285A", repost: "#23813A", quote: "#7A4FD0", player: "#EEF1EB", playerInk: "#656A60", playEdge: "#A7AF9E"},
    dim: {bg: "#333539", surface: "#3B3E42", fg: "#FBFBFA", muted: "#B4B6B3", line: "#54575B", accent: "#A3AD9E", accentInk: "#1D1F1C", accent2: "#8A9A7E", accent2Ink: "#191C17", accent2t: "#A1AE98", like: "#FF82A6", repost: "#6AD884", quote: "#BCA3FF", player: "#C2CCB8", playerInk: "#232521"},
    dark: {bg: "#1C1D20", surface: "#282A2D", fg: "#FAFAF9", muted: "#A6A8A5", line: "#3B3D40", accent: "#8B9785", accentInk: "#191B18", accent2: "#8A9A7E", accent2Ink: "#191C17", accent2t: "#8A9A7E", like: "#FF6F98", repost: "#62D27C", quote: "#B79BFF", player: "#C2CCB8", playerInk: "#232521"},
  },
  'calm.stillwater': {
    light: {bg: "#FBFCFC", surface: "#FFFFFF", fg: "#191A1B", muted: "#696A6B", line: "#F8F9FA", accent: "#5C7881", accentInk: "#FFFFFF", accent2: "#79929A", accent2Ink: "#161A1C", accent2t: "#62777D", like: "#C4285A", repost: "#23813A", quote: "#7A4FD0", player: "#ECF1F2", playerInk: "#626A6D", playEdge: "#A2AFB5"},
    dim: {bg: "#33353A", surface: "#3B3E44", fg: "#FBFBFC", muted: "#B4B6B7", line: "#54575C", accent: "#9BADB3", accentInk: "#1C1F20", accent2: "#7E98A0", accent2Ink: "#171B1D", accent2t: "#9AAFB5", like: "#FF85A8", repost: "#6AD884", quote: "#BCA3FF", player: "#BCCCD2", playerInk: "#222526"},
    dark: {bg: "#1C1E21", surface: "#282B2F", fg: "#FAFBFB", muted: "#A6A8A9", line: "#3B3E42", accent: "#81979F", accentInk: "#171B1D", accent2: "#7E98A0", accent2Ink: "#171B1D", accent2t: "#7E98A0", like: "#FF6F98", repost: "#62D27C", quote: "#B79BFF", player: "#BCCCD2", playerInk: "#222526"},
  },
  'calm.lilac': {
    light: {bg: "#FCFCFC", surface: "#FFFFFF", fg: "#1A1A1B", muted: "#6D6C6F", line: "#F9F8FA", accent: "#7A6E8E", accentInk: "#FFFFFF", accent2: "#9488A7", accent2Ink: "#1B181E", accent2t: "#786F88", like: "#C4285A", repost: "#23813A", quote: "#7A4FD0", player: "#F1EFF4", playerInk: "#6A6770", playEdge: "#AFAABA"},
    dim: {bg: "#33353A", surface: "#3B3E44", fg: "#FBFBFC", muted: "#B5B5B7", line: "#54575C", accent: "#AFA8BB", accentInk: "#201E22", accent2: "#9C90B0", accent2Ink: "#1C1A20", accent2t: "#B0A7C0", like: "#FF85A8", repost: "#6AD884", quote: "#BCA3FF", player: "#CCC6D8", playerInk: "#252427"},
    dark: {bg: "#1D1D21", surface: "#292A2F", fg: "#FAFAFB", muted: "#A8A7AA", line: "#3C3D42", accent: "#9A91A9", accentInk: "#1C1A1E", accent2: "#9A8EAE", accent2Ink: "#1C1A1F", accent2t: "#9A8EAE", like: "#FF6F98", repost: "#62D27C", quote: "#B79BFF", player: "#CCC6D8", playerInk: "#252427"},
  },
  'calm.slate': {
    light: {bg: "#EEEFEF", surface: "#FFFFFF", fg: "#050606", muted: "#5C5D5E", line: "#DDDEDF", accent: "#667481", accentInk: "#FFFFFF", accent2: "#84909D", accent2Ink: "#181A1C", accent2t: "#6C767F", like: "#C4285A", repost: "#23813A", quote: "#7A4FD0", player: "#EBEEF1", playerInk: "#60666B", playEdge: "#A6B0B9"},
    dim: {bg: "#1E2227", surface: "#23272D", fg: "#EAEAEB", muted: "#989A9A", line: "#404348", accent: "#8291A0", accentInk: "#171A1D", accent2: "#9AA8B6", accent2Ink: "#1C1E21", accent2t: "#9AA8B6", like: "#FF7AA0", repost: "#6AD884", quote: "#BCA3FF", player: "#B8C4CE", playerInk: "#212325"},
    dark: {bg: "#101215", surface: "#171A1E", fg: "#E6E6E7", muted: "#8B8C8D", line: "#2C2F32", accent: "#7A8A9A", accentInk: "#16191C", accent2: "#9AA8B6", accent2Ink: "#1C1E21", accent2t: "#9AA8B6", like: "#FF6F98", repost: "#62D27C", quote: "#B79BFF", player: "#B8C4CE", playerInk: "#212325"},
  },
  'calm.charcoal': {
    light: {bg: "#EDEDEE", surface: "#FFFFFF", fg: "#040405", muted: "#59595A", line: "#DCDCDC", accent: "#717376", accentInk: "#FFFFFF", accent2: "#8D8F92", accent2Ink: "#191A1A", accent2t: "#727476", like: "#C4285A", repost: "#23813A", quote: "#7A4FD0", player: "#F0F0F1", playerInk: "#68696B", playEdge: "#ACAEB1"},
    dim: {bg: "#1D2024", surface: "#22252A", fg: "#E9E9E9", muted: "#969697", line: "#3F4146", accent: "#8C8E92", accentInk: "#191A1A", accent2: "#A8AAAE", accent2Ink: "#1E1F1F", accent2t: "#A8AAAE", like: "#FF7AA0", repost: "#6AD884", quote: "#BCA3FF", player: "#C8CACE", playerInk: "#242425"},
    dark: {bg: "#0F1114", surface: "#16181C", fg: "#E5E5E5", muted: "#888889", line: "#2B2D30", accent: "#8A8C90", accentInk: "#19191A", accent2: "#A8AAAE", accent2Ink: "#1E1F1F", accent2t: "#A8AAAE", like: "#FF6F98", repost: "#62D27C", quote: "#B79BFF", player: "#C8CACE", playerInk: "#242425"},
  },
  'blobs.peach': {
    light: {bg: "#FFFDFE", surface: "#FFFFFF", fg: "#1E1C1D", muted: "#6F6B6C", line: "#FFFBFD", accent: "#B5576F", accentInk: "#FFFFFF", accent2: "#CE774D", accent2Ink: "#25150E", accent2t: "#A8613F", like: "#C8283C", repost: "#23813A", quote: "#7A4FD0", player: "#FFF2DA", playerInk: "#7A653B", playEdge: "#CCA862"},
    dim: {bg: "#38373D", surface: "#414047", fg: "#FFFDFE", muted: "#BDB8BA", line: "#5A595F", accent: "#EE95AB", accentInk: "#2B1B1F", accent2: "#F08A5A", accent2Ink: "#2B1910", accent2t: "#F2986E", like: "#FF8F8F", repost: "#6AD884", quote: "#BCA3FF", player: "#FFD27A", playerInk: "#2E2616"},
    dark: {bg: "#1F1F22", surface: "#2C2C30", fg: "#FFFCFD", muted: "#B2ACAE", line: "#3F3F43", accent: "#E8708E", accentInk: "#2A141A", accent2: "#F08A5A", accent2Ink: "#2B1910", accent2t: "#F08A5A", like: "#FF6B6B", repost: "#62D27C", quote: "#B79BFF", player: "#FFD27A", playerInk: "#2E2616"},
  },
  'blobs.lagoon': {
    light: {bg: "#F3FBFD", surface: "#FFFFFF", fg: "#0D191B", muted: "#586E72", line: "#E8F8FA", accent: "#257D90", accentInk: "#FFFFFF", accent2: "#688BEB", accent2Ink: "#13192A", accent2t: "#5572C0", like: "#C4285A", repost: "#23813A", quote: "#7A4FD0", player: "#E4FBEF", playerInk: "#4C735F", playEdge: "#7BBB9A"},
    dim: {bg: "#27343A", surface: "#2D3D44", fg: "#F1FBFC", muted: "#9EB6B9", line: "#48565C", accent: "#59B3C6", accentInk: "#102024", accent2: "#6A8EF0", accent2Ink: "#131A2B", accent2t: "#88A5F3", like: "#FF7DA2", repost: "#6AD884", quote: "#BCA3FF", player: "#9EF0C6", playerInk: "#1C2B24"},
    dark: {bg: "#151D21", surface: "#1E2A2F", fg: "#EEFAFB", muted: "#8AA6AA", line: "#323D42", accent: "#2FA0B8", accentInk: "#081D21", accent2: "#6A8EF0", accent2Ink: "#131A2B", accent2t: "#6A8EF0", like: "#FF6F98", repost: "#62D27C", quote: "#B79BFF", player: "#9EF0C6", playerInk: "#1C2B24"},
  },
  'blobs.berry': {
    light: {bg: "#FAF6FF", surface: "#FFFFFF", fg: "#17111F", muted: "#736582", line: "#F5ECFF", accent: "#9156D3", accentInk: "#FFFFFF", accent2: "#DD62A2", accent2Ink: "#28121D", accent2t: "#B65186", like: "#C8283C", repost: "#23813A", quote: "#7A4FD0", player: "#DEE4FF", playerInk: "#505D94", playEdge: "#8AA0FF"},
    dim: {bg: "#312C3F", surface: "#393349", fg: "#F9F3FF", muted: "#B3A7C2", line: "#534E61", accent: "#B88DE9", accentInk: "#21192A", accent2: "#F06AB0", accent2Ink: "#2B1320", accent2t: "#F279B8", like: "#FF7777", repost: "#6AD884", quote: "#BCA3FF", player: "#8AA0FF", playerInk: "#191D2E"},
    dark: {bg: "#1B1923", surface: "#262332", fg: "#F8F1FF", muted: "#A292B3", line: "#3A3744", accent: "#AA76E5", accentInk: "#1F1529", accent2: "#F06AB0", accent2Ink: "#2B1320", accent2t: "#F06AB0", like: "#FF6B6B", repost: "#62D27C", quote: "#B79BFF", player: "#8AA0FF", playerInk: "#191D2E"},
  },
  'blobs.citrus': {
    light: {bg: "#FFFCF1", surface: "#FFFFFF", fg: "#1F1A09", muted: "#736A4D", line: "#FFF9E3", accent: "#AC631F", accentInk: "#FFFFFF", accent2: "#55A030", accent2Ink: "#0F1D09", accent2t: "#448126", like: "#C4285A", repost: "#23813A", quote: "#7A4FD0", player: "#FFF4CD", playerInk: "#7A6825", playEdge: "#C7A83C"},
    dim: {bg: "#383529", surface: "#413E30", fg: "#FFFBED", muted: "#BFB593", line: "#5A574B", accent: "#EB9748", accentInk: "#2A1B0D", accent2: "#5CAE34", accent2Ink: "#111F09", accent2t: "#76BB54", like: "#FF85A8", repost: "#6AD884", quote: "#BCA3FF", player: "#FFD84D", playerInk: "#2E270E"},
    dark: {bg: "#1F1D16", surface: "#2C2A20", fg: "#FFFAEA", muted: "#B3A881", line: "#3F3D34", accent: "#E8862A", accentInk: "#2A1808", accent2: "#5CAE34", accent2Ink: "#111F09", accent2t: "#5CAE34", like: "#FF6F98", repost: "#62D27C", quote: "#B79BFF", player: "#FFD84D", playerInk: "#2E270E"},
  },
  'blobs.midnight': {
    light: {bg: "#ECECEE", surface: "#FFFFFF", fg: "#020206", muted: "#55545D", line: "#D9D9DE", accent: "#6A5AD0", accentInk: "#FFFFFF", accent2: "#2A9ABA", accent2Ink: "#081C21", accent2t: "#227E99", like: "#C4285A", repost: "#23813A", quote: "#7A4FD0", player: "#E9D1E4", playerInk: "#824375", playEdge: "#B05A9E"},
    dim: {bg: "#1C1D26", surface: "#20222C", fg: "#E8E7EA", muted: "#95959B", line: "#3D3F47", accent: "#8E82DB", accentInk: "#1A1727", accent2: "#2A9ABA", accent2Ink: "#081C21", accent2t: "#2A9ABA", like: "#FF7AA0", repost: "#6AD884", quote: "#BCA3FF", player: "#B361A2", playerInk: "#1A0E17"},
    dark: {bg: "#0F0F14", surface: "#15161D", fg: "#E3E2E6", muted: "#88878E", line: "#2A2B31", accent: "#8274D8", accentInk: "#171527", accent2: "#2A9ABA", accent2Ink: "#081C21", accent2t: "#2A9ABA", like: "#FF6F98", repost: "#62D27C", quote: "#B79BFF", player: "#B361A2", playerInk: "#1A0E17"},
  },
  'aesthetics.frutigeraero': {
    light: {bg: "#F7FDFE", surface: "#FFFFFF", fg: "#131B1D", muted: "#5D6D70", line: "#EFFBFD", accent: "#2477C1", accentInk: "#FFFFFF", accent2: "#4E9E35", accent2Ink: "#0E1C0A", accent2t: "#40822B", like: "#C4285A", repost: "#23813A", quote: "#7A4FD0", player: "#D2F6F9", playerInk: "#2F7074", playEdge: "#50BCC3", playerEdgeImg: "linear-gradient(135deg, #3AA0EE, #5FE0E8, #78C850)", tabLine: "linear-gradient(90deg, #3AA0EE, #5FE0E8, #78C850)"},
    dim: {bg: "#2C373D", surface: "#334047", fg: "#F5FCFE", muted: "#A8B9BE", line: "#4E595F", accent: "#72B2EB", accentInk: "#15202A", accent2: "#5CA645", accent2Ink: "#111E0C", accent2t: "#80B96E", like: "#FF85A8", repost: "#6AD884", quote: "#BCA3FF", player: "#5FE0E8", playerInk: "#11282A", playerEdgeImg: "linear-gradient(135deg, #3AA0EE, #5FE0E8, #78C850)", tabLine: "linear-gradient(90deg, #3AA0EE, #5FE0E8, #78C850)"},
    dark: {bg: "#181E22", surface: "#222B31", fg: "#F3FCFD", muted: "#97ABAF", line: "#363E44", accent: "#4498E4", accentInk: "#0C1B29", accent2: "#4E9E35", accent2Ink: "#0E1C0A", accent2t: "#59A441", like: "#FF6F98", repost: "#62D27C", quote: "#B79BFF", player: "#5FE0E8", playerInk: "#11282A", playerEdgeImg: "linear-gradient(135deg, #3AA0EE, #5FE0E8, #78C850)", tabLine: "linear-gradient(90deg, #3AA0EE, #5FE0E8, #78C850)"},
  },
  'aesthetics.vaporwave': {
    light: {bg: "#F9F8FE", surface: "#FFFFFF", fg: "#16141D", muted: "#6E697B", line: "#F4F0FD", accent: "#C1429B", accentInk: "#FFFFFF", accent2: "#259D98", accent2Ink: "#071C1B", accent2t: "#1E817D", like: "#C8283C", repost: "#23813A", quote: "#7A4FD0", player: "#E3D6FF", playerInk: "#6949AD", playEdge: "#9B6BFF", playerEdgeImg: "linear-gradient(135deg, #FF71CE, #9B6BFF, #5EE6E0)", tabLine: "linear-gradient(90deg, #FF71CE, #9B6BFF, #5EE6E0)"},
    dim: {bg: "#2F2F3D", surface: "#373747", fg: "#F8F6FE", muted: "#B0ABBD", line: "#51515F", accent: "#ED7DCA", accentInk: "#2B1724", accent2: "#2EC4BE", accent2Ink: "#082322", accent2t: "#2EC4BE", like: "#FF7A7A", repost: "#6AD884", quote: "#BCA3FF", player: "#9B6BFF", playerInk: "#1C132E", playerEdgeImg: "linear-gradient(135deg, #FF71CE, #9B6BFF, #5EE6E0)", tabLine: "linear-gradient(90deg, #FF71CE, #9B6BFF, #5EE6E0)"},
    dark: {bg: "#1A1A22", surface: "#252530", fg: "#F7F4FD", muted: "#9F99AE", line: "#393943", accent: "#E756BB", accentInk: "#2A0F22", accent2: "#2EC4BE", accent2Ink: "#082322", accent2t: "#2EC4BE", like: "#FF6B6B", repost: "#62D27C", quote: "#B79BFF", player: "#9B6BFF", playerInk: "#1C132E", playerEdgeImg: "linear-gradient(135deg, #FF71CE, #9B6BFF, #5EE6E0)", tabLine: "linear-gradient(90deg, #FF71CE, #9B6BFF, #5EE6E0)"},
  },
  'aesthetics.synthwave': {
    light: {bg: "#EEEBF1", surface: "#FFFFFF", fg: "#050109", muted: "#5C5265", line: "#DDD8E3", accent: "#C73E7F", accentInk: "#FFFFFF", accent2: "#CC7B30", accent2Ink: "#251609", accent2t: "#A36326", like: "#C8283C", repost: "#23813A", quote: "#7A4FD0", player: "#E3CEF6", playerInk: "#763CAA", playEdge: "#9B4FE0", playerEdgeImg: "linear-gradient(135deg, #FF4FA3, #FF9A3C)", tabLine: "linear-gradient(90deg, #FF4FA3, #FF9A3C)"},
    dim: {bg: "#1F1C29", surface: "#242130", fg: "#EAE7ED", muted: "#9B94A2", line: "#403E4B", accent: "#FF4FA3", accentInk: "#2E0E1D", accent2: "#FF9A3C", accent2Ink: "#2E1C0B", accent2t: "#FF9A3C", like: "#FF6B6B", repost: "#6AD884", quote: "#BCA3FF", player: "#9B4FE0", playerInk: "#FFFFFF", playerEdgeImg: "linear-gradient(135deg, #FF4FA3, #FF9A3C)", tabLine: "linear-gradient(90deg, #FF4FA3, #FF9A3C)"},
    dark: {bg: "#100F16", surface: "#171620", fg: "#E6E2EA", muted: "#8E8595", line: "#2C2B34", accent: "#FF4FA3", accentInk: "#2E0E1D", accent2: "#FF9A3C", accent2Ink: "#2E1C0B", accent2t: "#FF9A3C", like: "#FF6B6B", repost: "#62D27C", quote: "#B79BFF", player: "#9B4FE0", playerInk: "#FFFFFF", playerEdgeImg: "linear-gradient(135deg, #FF4FA3, #FF9A3C)", tabLine: "linear-gradient(90deg, #FF4FA3, #FF9A3C)"},
  },
  'aesthetics.y2k': {
    light: {bg: "#FBFAFD", surface: "#FFFFFF", fg: "#18171B", muted: "#6C6A72", line: "#F6F5FB", accent: "#7566C8", accentInk: "#FFFFFF", accent2: "#4A8AD0", accent2Ink: "#0D1925", accent2t: "#4077B3", like: "#C4285A", repost: "#23813A", quote: "#7A4FD0", player: "#F0F2F6", playerInk: "#646870", playEdge: "#A8AFBC", playerEdgeImg: "linear-gradient(135deg, #C7C1E4, #A9C8EC, #F6F8FC, #D8CCF2, #BFE2F7)", tabLine: "linear-gradient(90deg, #C7C1E4, #A9C8EC, #F6F8FC, #D8CCF2, #BFE2F7)"},
    dim: {bg: "#31333B", surface: "#393B45", fg: "#F9F9FC", muted: "#B3B2BA", line: "#53545D", accent: "#AAA0E1", accentInk: "#1F1D29", accent2: "#5C96D5", accent2Ink: "#111B26", accent2t: "#7DABDD", like: "#FF7DA2", repost: "#6AD884", quote: "#BCA3FF", player: "#C8D0E0", playerInk: "#242528", playerEdgeImg: "linear-gradient(135deg, #C7C1E4, #A9C8EC, #F6F8FC, #D8CCF2, #BFE2F7)", tabLine: "linear-gradient(90deg, #C7C1E4, #A9C8EC, #F6F8FC, #D8CCF2, #BFE2F7)"},
    dark: {bg: "#1B1C21", surface: "#27282F", fg: "#F8F8FC", muted: "#A3A1AB", line: "#3A3B42", accent: "#9588D9", accentInk: "#1B1827", accent2: "#4A8AD0", accent2Ink: "#0D1925", accent2t: "#5C96D5", like: "#FF6F98", repost: "#62D27C", quote: "#B79BFF", player: "#C8D0E0", playerInk: "#242528", playerEdgeImg: "linear-gradient(135deg, #C7C1E4, #A9C8EC, #F6F8FC, #D8CCF2, #BFE2F7)", tabLine: "linear-gradient(90deg, #C7C1E4, #A9C8EC, #F6F8FC, #D8CCF2, #BFE2F7)"},
  },
  'aesthetics.cottagecore': {
    light: {bg: "#FCFCFA", surface: "#FFFFFF", fg: "#1A1B18", muted: "#6A6B66", line: "#F9FAF6", accent: "#637C4D", accentInk: "#FFFFFF", accent2: "#C07A76", accent2Ink: "#231615", accent2t: "#9D6461", like: "#C8283C", repost: "#23813A", quote: "#7A4FD0", player: "#FBF5E9", playerInk: "#736A54", playEdge: "#BBAC89"},
    dim: {bg: "#343637", surface: "#3C3F40", fg: "#FBFCF9", muted: "#B6B7B1", line: "#555859", accent: "#9FB28F", accentInk: "#1D201A", accent2: "#C58581", accent2Ink: "#231817", accent2t: "#D29F9C", like: "#FF8989", repost: "#6AD884", quote: "#BCA3FF", player: "#F0DDB0", playerInk: "#2B2820"},
    dark: {bg: "#1D1E1F", surface: "#292B2C", fg: "#FAFBF8", muted: "#A8A9A2", line: "#3C3E3F", accent: "#829A6D", accentInk: "#171C14", accent2: "#C07A76", accent2Ink: "#231615", accent2t: "#C4827E", like: "#FF6B6B", repost: "#62D27C", quote: "#B79BFF", player: "#F0DDB0", playerInk: "#2B2820"},
  },
  'aesthetics.darkacademia': {
    light: {bg: "#EFEDED", surface: "#FFFFFF", fg: "#070403", muted: "#5F5956", line: "#DFDCDA", accent: "#8A2A38", accentInk: "#FFFFFF", accent2: "#A68B51", accent2Ink: "#1E190F", accent2t: "#887243", like: "#C8283C", repost: "#23813A", quote: "#7A4FD0", player: "#DED2CA", playerInk: "#714F34", playEdge: "#8A6040"},
    dim: {bg: "#202022", surface: "#252528", fg: "#EBE9E8", muted: "#9B9694", line: "#414144", accent: "#B97F88", accentInk: "#211718", accent2: "#B89A5A", accent2Ink: "#211C10", accent2t: "#B89A5A", like: "#FF6B6B", repost: "#6AD884", quote: "#BCA3FF", player: "#936D4F", playerInk: "#FFFFFF"},
    dark: {bg: "#121113", surface: "#19181B", fg: "#E7E4E3", muted: "#8E8886", line: "#2E2D30", accent: "#B2727C", accentInk: "#201516", accent2: "#B89A5A", accent2Ink: "#211C10", accent2t: "#B89A5A", like: "#FF6B6B", repost: "#62D27C", quote: "#B79BFF", player: "#8A6040", playerInk: "#FFFFFF"},
  },
  'aesthetics.pastelgoth': {
    light: {bg: "#EDEDED", surface: "#FFFFFF", fg: "#030304", muted: "#575659", line: "#DBDADC", accent: "#7D689A", accentInk: "#FFFFFF", accent2: "#659684", accent2Ink: "#121B18", accent2t: "#527A6C", like: "#C8283C", repost: "#23813A", quote: "#7A4FD0", player: "#FBE6F2", playerInk: "#835A70", playEdge: "#DF9ABE", playerEdgeImg: "linear-gradient(135deg, #C4A3F0, #F2A7CF, #9EEBCF)", tabLine: "linear-gradient(90deg, #C4A3F0, #F2A7CF, #9EEBCF)"},
    dim: {bg: "#1C1E24", surface: "#21232A", fg: "#E8E8E9", muted: "#989798", line: "#3E4046", accent: "#C4A3F0", accentInk: "#231D2B", accent2: "#9EEBCF", accent2Ink: "#1C2A25", accent2t: "#9EEBCF", like: "#FF6B6B", repost: "#6AD884", quote: "#BCA3FF", player: "#F2A7CF", playerInk: "#2C1E25", playerEdgeImg: "linear-gradient(135deg, #C4A3F0, #F2A7CF, #9EEBCF)", tabLine: "linear-gradient(90deg, #C4A3F0, #F2A7CF, #9EEBCF)"},
    dark: {bg: "#0F1014", surface: "#16171C", fg: "#E4E3E4", muted: "#89898B", line: "#2B2C30", accent: "#C4A3F0", accentInk: "#231D2B", accent2: "#9EEBCF", accent2Ink: "#1C2A25", accent2t: "#9EEBCF", like: "#FF6B6B", repost: "#62D27C", quote: "#B79BFF", player: "#F2A7CF", playerInk: "#2C1E25", playerEdgeImg: "linear-gradient(135deg, #C4A3F0, #F2A7CF, #9EEBCF)", tabLine: "linear-gradient(90deg, #C4A3F0, #F2A7CF, #9EEBCF)"},
  },
  'aesthetics.retro70s': {
    light: {bg: "#FEF6EF", surface: "#FFFFFF", fg: "#1D1107", muted: "#806854", line: "#FDECE0", accent: "#BF5526", accentInk: "#FFFFFF", accent2: "#B5842D", accent2Ink: "#211808", accent2t: "#946C25", like: "#C4285A", repost: "#23813A", quote: "#7A4FD0", player: "#E4CBC3", playerInk: "#8D3D25", playEdge: "#A0452A", playerEdgeImg: "linear-gradient(135deg, #F2C14E, #F08A3C, #D9612B, #A0452A, #5C3520)", tabLine: "linear-gradient(90deg, #F2C14E, #F08A3C, #D9612B, #A0452A, #5C3520)"},
    dim: {bg: "#362C27", surface: "#3F332D", fg: "#FEF3EC", muted: "#BDA592", line: "#584E48", accent: "#E38A62", accentInk: "#291912", accent2: "#E8A93A", accent2Ink: "#2A1E0A", accent2t: "#E8A93A", like: "#FF7AA0", repost: "#6AD884", quote: "#BCA3FF", player: "#B7725D", playerInk: "#211511", playerEdgeImg: "linear-gradient(135deg, #F2C14E, #F08A3C, #D9612B, #B56E59, #937A6C)", tabLine: "linear-gradient(90deg, #F2C14E, #F08A3C, #D9612B, #B56E59, #937A6C)"},
    dark: {bg: "#1E1915", surface: "#2B231E", fg: "#FDF1E8", muted: "#AE927C", line: "#3E3732", accent: "#DC6E3C", accentInk: "#28140B", accent2: "#E8A93A", accent2Ink: "#2A1E0A", accent2t: "#E8A93A", like: "#FF6F98", repost: "#62D27C", quote: "#B79BFF", player: "#AD5F48", playerInk: "#FFFFFF", playerEdgeImg: "linear-gradient(135deg, #F2C14E, #F08A3C, #D9612B, #AA583F, #866A5A)", tabLine: "linear-gradient(90deg, #F2C14E, #F08A3C, #D9612B, #AA583F, #866A5A)"},
  },
}

export const SHOW_NEW_CYCLES: Readonly<Record<string, ShowNewCycle>> = {
  'pride.rainbow': {light: [["#E40303", "#FFFFFF"], ["#FF8C00", "#1A1206"], ["#FFED00", "#1A1206"], ["#008026", "#FFFFFF"], ["#004DFF", "#FFFFFF"], ["#750787", "#FFFFFF"]], dim: [["#FF4D4D", "#1A1206"], ["#FF8C00", "#1A1206"], ["#FFED00", "#1A1206"], ["#3DCB6A", "#1A1206"], ["#6E9BFF", "#1A1206"], ["#B05CC8", "#1A1206"]], dark: [["#FF4D4D", "#1A1206"], ["#FF8C00", "#1A1206"], ["#FFED00", "#1A1206"], ["#3DCB6A", "#1A1206"], ["#6E9BFF", "#1A1206"], ["#B05CC8", "#1A1206"]], edge: {"light": "rgb(0 0 0 / 0.35)"}},
  'pride.philly': {light: [["#000000", "#FFFFFF"], ["#784F17", "#FFFFFF"], ["#E40303", "#FFFFFF"], ["#FF8C00", "#1A1206"], ["#FFED00", "#1A1206"], ["#008026", "#FFFFFF"], ["#004DFF", "#FFFFFF"], ["#750787", "#FFFFFF"]], dim: [["#C48A4E", "#1A1206"], ["#FF4D4D", "#1A1206"], ["#FF8C00", "#1A1206"], ["#FFED00", "#1A1206"], ["#3DCB6A", "#1A1206"], ["#6E9BFF", "#1A1206"], ["#B05CC8", "#1A1206"]], dark: [["#C48A4E", "#1A1206"], ["#FF4D4D", "#1A1206"], ["#FF8C00", "#1A1206"], ["#FFED00", "#1A1206"], ["#3DCB6A", "#1A1206"], ["#6E9BFF", "#1A1206"], ["#B05CC8", "#1A1206"]], edge: {"light": "rgb(0 0 0 / 0.35)"}},
  'pride.queer': {light: [["#000000", "#FFFFFF"], ["#99D9EA", "#1A1206"], ["#00A2E8", "#1A1206"], ["#B5E61D", "#1A1206"], ["#FFC90E", "#1A1206"], ["#FD6666", "#1A1206"], ["#FFAEC9", "#1A1206"]], dim: [["#99D9EA", "#1A1206"], ["#00A2E8", "#1A1206"], ["#B5E61D", "#1A1206"], ["#FFFFFF", "#1A1206"], ["#FFC90E", "#1A1206"], ["#FD6666", "#1A1206"], ["#FFAEC9", "#1A1206"]], dark: [["#99D9EA", "#1A1206"], ["#00A2E8", "#1A1206"], ["#B5E61D", "#1A1206"], ["#FFFFFF", "#1A1206"], ["#FFC90E", "#1A1206"], ["#FD6666", "#1A1206"], ["#FFAEC9", "#1A1206"]], edge: {"light": "rgb(0 0 0 / 0.35)"}},
  'pride.pan': {light: [["#C8106A", "#FFFFFF"], ["#FFD800", "#2A2300"], ["#0A73B5", "#FFFFFF"]], dim: [["#FF218C", "#2A0414"], ["#FFD800", "#2A2300"], ["#21B1FF", "#03213A"]], dark: [["#FF218C", "#2A0414"], ["#FFD800", "#2A2300"], ["#21B1FF", "#03213A"]], edge: {"light": "rgb(0 0 0 / 0.35)"}},
  'pride.polysexual': {light: [["#B8128A", "#FFFFFF"], ["#07D569", "#032A14"], ["#0B6BC4", "#FFFFFF"]], dim: [["#F61CB9", "#2A0420"], ["#07D569", "#032A14"], ["#1C92F6", "#03203A"]], dark: [["#F61CB9", "#2A0420"], ["#07D569", "#032A14"], ["#1C92F6", "#03203A"]], edge: {"light": "rgb(0 0 0 / 0.35)"}},
  'pride.neurodiversity': {light: [["#B8860B", "#1A1206"], ["#FF8C00", "#2A1500"], ["#C2006A", "#FFFFFF"], ["#5A4BC0", "#FFFFFF"], ["#00808A", "#FFFFFF"]], dim: [["#FFD700", "#2A2300"], ["#FF8C00", "#2A1500"], ["#FF69B4", "#3A0A22"], ["#9A8FF0", "#140F3A"], ["#00CED1", "#001A1C"]], dark: [["#FFD700", "#2A2300"], ["#FF8C00", "#2A1500"], ["#FF69B4", "#3A0A22"], ["#9A8FF0", "#140F3A"], ["#00CED1", "#001A1C"]], edge: {"light": "rgb(0 0 0 / 0.35)"}},
  'skies.aurora': {light: [["#28A874", "#071E15"], ["#21A1B0", "#061D20"], ["#8A5CFF", "#110C1F"]], dim: [["#3DFFB0", "#0B2E20"], ["#2BD4E8", "#08262A"], ["#8A5CFF", "#110C1F"]], dark: [["#3DFFB0", "#0B2E20"], ["#2BD4E8", "#08262A"], ["#8A5CFF", "#110C1F"]], edge: {"light": "rgb(0 0 0 / 0.35)"}},
  'gems.opal': {light: [["#B38999", "#20191C"], ["#998DC2", "#1C1923"], ["#6C9B95", "#131C1B"], ["#9E9572", "#1C1B15"]], dim: [["#FFC4DA", "#2E2327"], ["#C9BAFF", "#24212E"], ["#A4EBE2", "#1E2A29"], ["#FFF0B8", "#2E2B21"]], dark: [["#FFC4DA", "#2E2327"], ["#C9BAFF", "#24212E"], ["#A4EBE2", "#1E2A29"], ["#FFF0B8", "#2E2B21"]], edge: {"light": "rgb(0 0 0 / 0.35)"}},
  'gems.oilslick': {light: [["#B0358C", "#FFFFFF"], ["#4A2E9E", "#FFFFFF"], ["#1E8C8A", "#041515"], ["#A8891E", "#1E1905"]], dim: [["#B54193", "#FFFFFF"], ["#7560B5", "#FFFFFF"], ["#1E8C8A", "#041515"], ["#A8891E", "#1E1905"]], dark: [["#B0358C", "#FFFFFF"], ["#6E58B1", "#FFFFFF"], ["#1E8C8A", "#041515"], ["#A8891E", "#1E1905"]], edge: {"light": "rgb(0 0 0 / 0.35)"}},
  'gems.holographic': {light: [["#C77AB3", "#241620"], ["#9E88D6", "#1C1827"], ["#5C9EA8", "#111C1E"], ["#619E7C", "#111C16"], ["#9E9662", "#1C1B12"]], dim: [["#FF9DE6", "#2E1C29"], ["#BCA2FF", "#221D2E"], ["#8CEFFF", "#192B2E"], ["#9DFFC8", "#1C2E24"], ["#FFF29E", "#2E2C1C"]], dark: [["#FF9DE6", "#2E1C29"], ["#BCA2FF", "#221D2E"], ["#8CEFFF", "#192B2E"], ["#9DFFC8", "#1C2E24"], ["#FFF29E", "#2E2C1C"]], edge: {"light": "rgb(0 0 0 / 0.35)"}},
  'aesthetics.vaporwave': {light: [["#E666B9", "#291221"], ["#9B6BFF", "#1C132E"], ["#42A19D", "#0C1D1C"]], dim: [["#FF71CE", "#2E1425"], ["#9B6BFF", "#1C132E"], ["#5EE6E0", "#112928"]], dark: [["#FF71CE", "#2E1425"], ["#9B6BFF", "#1C132E"], ["#5EE6E0", "#112928"]], edge: {"light": "rgb(0 0 0 / 0.35)"}},
}
