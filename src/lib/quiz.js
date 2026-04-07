export function shuffle(array) {
  const copy = [...array];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [copy[index], copy[swapIndex]] = [copy[swapIndex], copy[index]];
  }
  return copy;
}

export function normalizeQuestion(question) {
  return {
    id: String(question.id),
    topic: String(question.topic || 'Clinical Medicine'),
    difficulty: String(question.difficulty || 'Medium'),
    timeLimit: Number(question.timeLimit || 45),
    questionText: String(question.questionText || '').trim(),
    choices: Array.isArray(question.choices) ? question.choices.map((choice) => String(choice).trim()) : [],
    correctAnswer: String(question.correctAnswer || '').trim(),
    explanation: String(question.explanation || '').trim(),
    isCustom: Boolean(question.isCustom),
  };
}

export function validateQuestion(question) {
  const normalized = normalizeQuestion(question);

  if (!normalized.questionText) {
    return 'Question text is required.';
  }
  if (normalized.choices.length !== 4) {
    return 'Each question must have exactly 4 choices.';
  }
  if (normalized.choices.some((choice) => !choice)) {
    return 'Choices cannot be empty.';
  }
  const uniqueChoices = new Set(normalized.choices.map((choice) => choice.toLowerCase()));
  if (uniqueChoices.size !== 4) {
    return 'All 4 choices must be distinct.';
  }
  if (!normalized.correctAnswer) {
    return 'A correct answer is required.';
  }
  if (!normalized.choices.includes(normalized.correctAnswer)) {
    return 'Correct answer must match one of the 4 choices exactly.';
  }
  if (normalized.timeLimit < 10 || normalized.timeLimit > 180) {
    return 'Time limit must be between 10 and 180 seconds.';
  }
  return null;
}

export function filterQuestions(questionBank, topic, difficulty) {
  return questionBank.filter((question) => {
    const topicMatches = topic === 'All Topics' || question.topic === topic;
    const difficultyMatches = difficulty === 'All Difficulties' || question.difficulty === difficulty;
    return topicMatches && difficultyMatches;
  });
}

export function buildQuizRound(questionBank, count) {
  const selected = shuffle(questionBank).slice(0, Math.min(count, questionBank.length));
  return selected.map((question) => ({
    ...question,
    shuffledChoices: shuffle(question.choices),
  }));
}

export function makeCustomQuestionId() {
  return `custom-${crypto.randomUUID()}`;
}
