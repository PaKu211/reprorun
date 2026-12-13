"""Python implementation of the synthetic ticket experiment for Sandcovery."""
import math
import re
import json
import time


def run(train, tests):
    def tokens(text):
        return [t for t in re.findall('[a-z]+', text.lower()) if t not in ('a', 'my', 'on', 'in')]

    examples = [(label, tokens(s)) for label, texts in train.items() for s in texts.split(' | ')]
    groups = {k: [w for label, words in examples if label == k for w in words] for k in train}
    vocab = {w for words in groups.values() for w in words}

    def classify(text):
        terms = [w for w in tokens(text) if w in vocab]

        def similarity(item):
            words = item[1]
            return sum(w in terms for w in words) / math.sqrt(len(words))

        def log_likelihood(label):
            words = groups[label]
            return sum(math.log((words.count(w) + 1) / (len(words) + len(vocab))) for w in terms)

        return {'A': max(examples, key=similarity)[0], 'B': max(train, key=log_likelihood)}

    events, predictions, summary, tasks = [], [], [], []
    for gold, texts in tests.items():
        for text in texts:
            task = f'Q{len(tasks)+1:02}'
            tasks.append(task)
            start = time.monotonic()
            pred = classify(text)
            timeout = time.monotonic() - start > 30
            predictions.append(dict(task_id=task, text=text, gold=gold, **pred))
            for agent, label in pred.items():
                status = 'timeout' if timeout else ('pass' if label == gold else 'fail')
                item = dict(agent=agent, task_id=task, status=status)
                events.append(dict(**item, event_id='sandcovery-' + agent + task))
                summary.append(item)
    manifest = dict(dataset='routing-v1', grader='exact-category-v1', tasks=tasks, seconds=30, attempts=1)
    return dict(manifest=manifest, events=events, predictions=predictions, summary=summary)
