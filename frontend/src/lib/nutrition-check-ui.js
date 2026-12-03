// The words of the Coach's diet check, in English and Portuguese (pt also serves pt-BR); any other
// language shows the English until it is translated, the same approach as lib/nutrition-ui.js.
// The tone is a reading of records: numbers, periods and options, never a verdict on a person.
import { getLang } from './i18n-core.js'

const T = {
  en: {
    title: 'Diet check',
    ask: 'Check my nutrition targets',
    askSub: 'Weight, measurements, food and training, read together',
    chip: 'Diet check',
    user: 'Check whether my nutrition targets still fit how I am progressing.',
    typing: 'Reading your weight, food and training…',
    shareTitle: 'Share your nutrition summary?',
    shareMsg: 'The Coach reads weekly averages of your weight, calories and macros, and your targets. No food names and no notes. You can switch this off under What the Coach sees.',
    shareYes: 'Share and continue',
    optTitle: 'Nutrition summary',
    optSub: 'Weekly averages of your weight, calories and macros, and your targets, for the diet check. No food names. Off until you switch it on.',
    situation: 'Situation', data: 'Data used', period: 'Period: {0} to {1}', adjust: 'Recommended adjustment', why: 'Why', impact: 'What to expect',
    timing: 'How the day is spread', confidence: 'Confidence: {0}', low: 'low', medium: 'medium', high: 'high',
    now: 'Now', suggested: 'Suggested', notSet: 'not set',
    goalLose: 'Goal: lose weight', goalGain: 'Goal: gain weight', goalMaintain: 'Goal: maintain weight',
    noAdjust: 'No change to your targets is suggested. The notes above are for you to read.',
    professional: 'Worth showing to a dietitian or doctor',
    professionalDefault: 'Some of what your records show is outside what an app can judge.',
    disclaimer: 'This is a reading of your own records, not medical advice. Weight and body measurements move with water and measurement error. For anything about your health, ask a doctor or a registered dietitian.',
    stale: 'Your targets changed since this check, so it no longer applies. Check again to get a fresh reading.',
    apply: 'Update my targets', notNow: 'Not now', again: 'Check again', gotIt: 'Got it',
    confirmTitle: 'Update your daily targets?',
    confirmMsg: 'Your daily targets change from {0} to {1}. Your meal plans and the meals you logged stay exactly as they are.',
    confirmBtn: 'Update targets',
    applied: 'Targets updated',
    appliedChat: 'Done. Your daily targets are now {0}. Your plans and your log are untouched. I will look again in a few weeks.',
    declinedChat: 'Okay, your targets stay as they are.',
    readChat: 'Noted. Nothing was changed.',
    againChat: 'Checking again with your latest records.',
    readNotShared: 'Nutrition is not shared with the Coach yet. Turn it on under What the Coach sees to get a diet check.',
    readNotEnough: 'There are not enough records for a diet check yet. {0} I assume nothing about the days you did not log.',
    missWeight: 'I need at least four weigh-ins over two weeks or more.',
    missIntake: 'I need food logged on at least seven days.',
    missGoal: 'Set a goal (lose, maintain or gain) in your nutrition targets.',
    historyKind: 'Diet check', recapApplied: 'Targets updated', recapDeclined: 'Declined', recapRead: 'Read', recapAgain: 'Checked again',
    days: '{0} days',
    kcal: 'kcal', protein: 'Protein', carbs: 'Carbs', fat: 'Fat'
  },
  pt: {
    title: 'Check-up da dieta',
    ask: 'Revisar minhas metas de nutrição',
    askSub: 'Peso, medidas, alimentação e treino, lidos em conjunto',
    chip: 'Check-up da dieta',
    user: 'Verifique se minhas metas de nutrição ainda combinam com a minha evolução.',
    typing: 'Lendo seu peso, sua alimentação e seus treinos…',
    shareTitle: 'Compartilhar seu resumo de nutrição?',
    shareMsg: 'O Treinador lê médias semanais do seu peso, calorias e macros, e as suas metas. Sem nomes de alimentos e sem anotações. Você pode desligar em O que o Treinador vê.',
    shareYes: 'Compartilhar e continuar',
    optTitle: 'Resumo de nutrição',
    optSub: 'Médias semanais do seu peso, calorias e macros, e as suas metas, para o check-up da dieta. Sem nomes de alimentos. Desligado até você ligar.',
    situation: 'Situação', data: 'Dados usados', period: 'Período: {0} a {1}', adjust: 'Ajuste recomendado', why: 'Por quê', impact: 'O que esperar',
    timing: 'Distribuição do dia', confidence: 'Confiança: {0}', low: 'baixa', medium: 'média', high: 'alta',
    now: 'Agora', suggested: 'Sugerido', notSet: 'não definida',
    goalLose: 'Objetivo: perder peso', goalGain: 'Objetivo: ganhar peso', goalMaintain: 'Objetivo: manter o peso',
    noAdjust: 'Nenhuma mudança nas suas metas é sugerida. As observações acima são para você ler.',
    professional: 'Vale mostrar a um nutricionista ou médico',
    professionalDefault: 'Parte do que os seus registros mostram está fora do que um aplicativo consegue avaliar.',
    disclaimer: 'Esta é uma leitura dos seus próprios registros, não uma orientação médica. Peso e medidas variam com a água e com o erro de medição. Para qualquer assunto de saúde, consulte um médico ou um nutricionista.',
    stale: 'Suas metas mudaram depois deste check-up, então ele não vale mais. Revise de novo para uma leitura atual.',
    apply: 'Atualizar minhas metas', notNow: 'Agora não', again: 'Revisar de novo', gotIt: 'Entendi',
    confirmTitle: 'Atualizar suas metas diárias?',
    confirmMsg: 'Suas metas diárias mudam de {0} para {1}. Seus planos alimentares e as refeições que você registrou continuam exatamente como estão.',
    confirmBtn: 'Atualizar metas',
    applied: 'Metas atualizadas',
    appliedChat: 'Pronto. Suas metas diárias agora são {0}. Seus planos e seu diário não foram tocados. Volto a olhar em algumas semanas.',
    declinedChat: 'Certo, suas metas continuam como estão.',
    readChat: 'Anotado. Nada foi alterado.',
    againChat: 'Revisando de novo com os seus registros mais recentes.',
    readNotShared: 'A nutrição ainda não é compartilhada com o Treinador. Ligue em O que o Treinador vê para receber um check-up da dieta.',
    readNotEnough: 'Ainda não há registros suficientes para um check-up da dieta. {0} Não suponho nada sobre os dias que você não registrou.',
    missWeight: 'Preciso de pelo menos quatro pesagens ao longo de duas semanas ou mais.',
    missIntake: 'Preciso de alimentação registrada em pelo menos sete dias.',
    missGoal: 'Defina um objetivo (perder, manter ou ganhar) nas suas metas de nutrição.',
    historyKind: 'Check-up da dieta', recapApplied: 'Metas atualizadas', recapDeclined: 'Recusado', recapRead: 'Lido', recapAgain: 'Revisado de novo',
    days: '{0} dias',
    kcal: 'kcal', protein: 'Proteína', carbs: 'Carboidratos', fat: 'Gordura'
  }
};

const pack = lang => (lang === 'pt' || lang === 'pt-BR' ? T.pt : T.en);

/** The diet check's text for `key` in the app's language (English when it has none), with {0}, {1} filled in. */
export function ck(key, ...args) {
  const s = pack(getLang())[key] ?? T.en[key] ?? key;
  return s.replace(/\{(\d+)\}/g, (m, i) => (args[i] == null ? m : String(args[i])));
}

export const NUTRITION_CHECK_TEXT = T;
