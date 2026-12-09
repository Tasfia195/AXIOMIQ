# Statistics & Machine Learning — Study Notes (sample for the Knowledge Base)

## Central Limit Theorem
The Central Limit Theorem (CLT) states that the sampling distribution of the sample mean approaches a normal
distribution as the sample size n grows, whatever the shape of the population distribution, provided the
population has a finite variance. A common rule of thumb is n ≥ 30. The standard error of the mean is σ/√n.

## Hypothesis testing
A null hypothesis H0 is tested against an alternative H1. The p-value is the probability of seeing data at least
as extreme as the observed data if H0 were true. If p < α (often 0.05) we reject H0. A Type I error is rejecting a
true H0 (probability α); a Type II error is failing to reject a false H0 (probability β). Power = 1 − β.

To compare the means of two independent groups use an independent two-sample t-test (Welch's t-test if the
variances differ). For more than two groups use one-way ANOVA. For categorical variables use the chi-square test
of independence.

## Linear regression assumptions
1. Linearity between predictors and the response.
2. Independence of the errors.
3. Homoscedasticity — constant variance of the residuals.
4. Normality of the residuals (important for inference, less for prediction).
5. No severe multicollinearity among predictors (check the variance inflation factor, VIF > 10 is a warning sign).

## Bias–variance trade-off
Simple models have high bias and low variance (underfitting); very flexible models have low bias and high variance
(overfitting). Regularisation (Ridge, Lasso), cross-validation and more data help find the balance.

## Classification metrics
Precision = TP / (TP + FP). Recall = TP / (TP + FN). F1 is the harmonic mean of precision and recall.
On imbalanced data accuracy can be misleading; prefer F1, recall, or the area under the ROC curve.

## Random forest
A random forest is an ensemble of decision trees trained on bootstrap samples with random feature subsets at each
split (bagging). Averaging many de-correlated trees reduces variance. Permutation importance measures how much the
score drops when one feature's values are shuffled.
