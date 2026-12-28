// What an agent does, as a sentence anybody understands. The engine sends a verb and an object, never a finished sentence.
const PHRASES = {
  en: {
    look: 'Looks at the picture {}', read: 'Reads {}', write: 'Writes {}', edit: 'Changes {}', find: 'Searches for “{}”',
    list: 'Looks through the files', page: 'Opens the page {}', web: 'Searches the web: {}', ask: 'Asks another agent: {}',
    skill: 'Follows the guide {}', plan: 'Updates its to-do list', question: 'Asks you something', deliver: 'Hands in its work', gear: 'Gets a tool it needs', tool: 'Uses {}',
    test: 'Runs the tests', install: 'Installs what the project needs', save: 'Saves a version of the work',
    publish: 'Uploads the work', run: 'Runs {}', does: '{}', say: '{}', request: 'You asked: {}',
  },
  es: {
    look: 'Mira la imagen {}', read: 'Lee {}', write: 'Escribe {}', edit: 'Cambia {}', find: 'Busca «{}»',
    list: 'Mira qué archivos hay', page: 'Abre la página {}', web: 'Busca en internet: {}', ask: 'Encarga a otro agente: {}',
    skill: 'Sigue la guía {}', plan: 'Pone al día su lista de tareas', question: 'Te pregunta algo', deliver: 'Entrega su trabajo', gear: 'Prepara una herramienta que necesita', tool: 'Usa {}',
    test: 'Pasa las pruebas', install: 'Instala lo que necesita el proyecto', save: 'Guarda una versión del trabajo',
    publish: 'Sube el trabajo', run: 'Ejecuta {}', does: '{}', say: '{}', request: 'Pediste: {}',
  },
}
export const phrase = (step, lang = 'en') => ((PHRASES[lang] || PHRASES.en)[step.verb] || '{}').replace('{}', () => step.what || '')
