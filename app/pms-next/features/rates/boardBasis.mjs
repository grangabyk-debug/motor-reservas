export const boards={unspecified:"Sin especificar",room:"Solo alojamiento",breakfast:"Desayuno incluido",half:"Media pensión",full:"Pensión completa",inclusive:"Todo incluido"}
export const boardLabel=key=>key&&key!=="unspecified"&&boards[key]?" · "+boards[key]:""
