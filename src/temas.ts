/** Palavras das sessões de gravação, 15 por dia. Só a palavra em português: o sinal quem faz é a pessoa. */
export interface Tema { nome: string; palavras: readonly string[] }

export const TEMAS: readonly Tema[] = [
  { nome: 'Café da manhã', palavras: ['café', 'leite', 'pão', 'manteiga', 'queijo', 'presunto', 'ovo', 'bolo', 'fruta', 'banana', 'maçã', 'suco', 'açúcar', 'comer', 'beber'] },
  { nome: 'Churrasco', palavras: ['churrasco', 'carne', 'frango', 'linguiça', 'peixe', 'arroz', 'feijão', 'salada', 'tomate', 'cebola', 'sal', 'refrigerante', 'água', 'fogo', 'faca'] },
];

/** Gravações de cada palavra por sessão. */
export const REPETICOES = 3;
