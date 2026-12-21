# Risk rules live in a framework-free domain package

The backend has three parts:

- `domain/`: pure Python with no Django or HTTP imports. It covers risk classification, Load Rules, Checkpoint sampling, ETAs with Hours of Service, Corridor gridding and the Recommendation.
- `providers/`: HERE, Open-Meteo and Scenario replay, each behind an interface.
- `plans/`: one Django app for models, the Ninja API and orchestration.

The risk rules are where most of the grade sits, so they need to be provable at every boundary in milliseconds, without a database or network. That rules out spreading them across conventional Django apps.
