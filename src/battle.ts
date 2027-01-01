export type Battle = { champion: string | null; challenger: number; done: boolean };

export function startBattle(ids: string[]): Battle {
  return { champion: ids[0] ?? null, challenger: 1, done: ids.length < 2 };
}

export function chooseBattle(battle: Battle, ids: string[], choice: string): Battle {
  if (battle.done || (choice !== battle.champion && choice !== ids[battle.challenger])) return battle;
  const challenger = battle.challenger + 1;
  return { champion: choice, challenger, done: challenger >= ids.length };
}
