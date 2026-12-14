# F17 synthetic evaluation · seed 17018

These are synthetic daily errors. Units vary by row. Lower MAE is better.
WAPE and improvement are ratios. A dash indicates unavailable evidence.
The baseline column is the validation winner among the four simple methods.
Live is the current forecast method. Tested and the last five columns describe the independent test.

## Synthetic north

Snapshot SHA-256 9696fe198dc215d0b76b69ef1f1d22a6f0be2b7db4c8d66272de991c1c86643c

Local elapsed seconds across all fits and forecasts, including refits

- features 0.100976

- training 0.180925

- prediction 0.048996

| Profile | Unit | Days | Train windows | Test days | Last MAE | Weekly MAE | Mean MAE | Zero MAE | Ridge MAE | Baseline | Live | Tested | MAE | RMSE | WAPE | Bias | Improvement |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| stable | each | 7 | 206 | 7 | 2.8571 | 4.8571 | 3.0000 | 10.8571 | 3.0000 | mean | mean | mean | 3.0000 | 3.9097 | 0.2763 | 2.1429 | 0.0000 |
| stable | each | 14 | 199 | 14 | 3.0714 | 4.5000 | 3.3571 | 10.5000 | 3.1429 | mean | mean | mean | 3.3571 | 3.9551 | 0.3197 | 2.5000 | 0.0000 |
| stable | each | 30 | 183 | 30 | 2.7000 | 3.7667 | 2.9000 | 11.5667 | 2.8333 | mean | mean | mean | 2.9000 | 3.7550 | 0.2507 | 1.4333 | 0.0000 |
| rising | kg | 7 | 206 | 7 | 0.5000 | 0.5893 | 0.5017 | 3.0179 | 0.5384 | mean | ridge | ridge | 0.5384 | 0.6788 | 0.1784 | 0.4613 | -0.0732 |
| rising | kg | 14 | 199 | 14 | 0.4375 | 0.5268 | 0.4375 | 3.3304 | 0.4230 | mean | ridge | ridge | 0.4230 | 0.5535 | 0.1270 | 0.2030 | 0.0331 |
| rising | kg | 30 | 183 | 30 | 0.5167 | 0.6167 | 0.5164 | 3.5333 | 0.5078 | mean | ridge | ridge | 0.5078 | 0.6262 | 0.1437 | 0.1559 | 0.0167 |
| falling | each | 7 | 206 | 7 | 2.4286 | 3.7143 | 2.4286 | 6.8571 | 2.5714 | last | ridge | ridge | 2.5714 | 3.2514 | 0.3750 | -0.2857 | -0.0588 |
| falling | each | 14 | 199 | 14 | 2.2143 | 3.2143 | 2.2143 | 5.9286 | 1.9286 | mean | ridge | ridge | 1.9286 | 2.4928 | 0.3253 | 0.2143 | 0.1290 |
| falling | each | 30 | 183 | 30 | 2.9333 | 3.5333 | 2.9333 | 4.6000 | 2.3000 | last | ridge | ridge | 2.3000 | 2.7142 | 0.5000 | 0.9667 | 0.2159 |
| weekly | each | 7 | 206 | 7 | 14.4286 | 4.0000 | 15.2857 | 21.1429 | 6.2857 | seasonal | seasonal | seasonal | 4.0000 | 5.1270 | 0.1892 | -4.0000 | 0.0000 |
| weekly | each | 14 | 199 | 14 | 13.3571 | 3.5000 | 14.9286 | 18.9286 | 5.5714 | seasonal | seasonal | seasonal | 3.5000 | 4.4801 | 0.1849 | -1.7857 | 0.0000 |
| weekly | each | 30 | 183 | 30 | 13.2333 | 3.7667 | 15.4333 | 18.8333 | 5.4333 | seasonal | seasonal | seasonal | 3.7667 | 5.1543 | 0.2000 | -1.1000 | 0.0000 |
| intermittent | kg | 7 | 206 | 7 | 0.1071 | 0.1071 | 0.1357 | 0.1071 | 0.1510 | last | last | last | 0.1071 | 0.2835 | 1.0000 | -0.1071 | 0.0000 |
| intermittent | kg | 14 | 199 | 14 | 0.1161 | 0.1161 | 0.1446 | 0.1161 | 0.1537 | last | last | last | 0.1161 | 0.3080 | 1.0000 | -0.1161 | 0.0000 |
| intermittent | kg | 30 | 183 | 30 | 0.0708 | 0.0708 | 0.1028 | 0.0708 | 0.1178 | zero | zero | zero | 0.0708 | 0.2294 | 1.0000 | -0.0708 | 0.0000 |
| slow | each | 7 | 206 | 7 | 0.0000 | 0.1429 | 0.0000 | 0.0000 | 0.0000 | last | last | last | 0.0000 | 0.0000 | — | 0.0000 | — |
| slow | each | 14 | 199 | 14 | 0.0000 | 0.1429 | 0.0000 | 0.0000 | 0.0000 | last | last | last | 0.0000 | 0.0000 | — | 0.0000 | — |
| slow | each | 30 | 183 | 30 | 0.0667 | 0.2000 | 0.0667 | 0.0667 | 0.0667 | last | last | last | 0.0667 | 0.2582 | 1.0000 | -0.0667 | 0.0000 |
| high | each | 7 | 206 | 7 | 31.1429 | 18.7143 | 11.1429 | 260.1429 | 9.0000 | mean | mean | mean | 11.1429 | 12.8730 | 0.0428 | -11.1429 | 0.0000 |
| high | each | 14 | 199 | 14 | 24.0714 | 18.2143 | 12.2143 | 252.9286 | 11.5000 | mean | mean | mean | 12.2143 | 14.0586 | 0.0483 | -3.9286 | 0.0000 |
| high | each | 30 | 183 | 30 | 23.9667 | 17.7000 | 13.0333 | 252.9000 | 12.4000 | mean | mean | mean | 13.0333 | 15.9426 | 0.0515 | -3.9000 | 0.0000 |
| stockout | kg | 7 | 155 | 7 | 0.6250 | 0.7679 | 0.3259 | 1.5000 | 0.3721 | mean | unavailable | ridge | 0.3721 | 0.5420 | 0.2481 | 0.3381 | -0.1420 |
| stockout | kg | 14 | 141 | 14 | 0.6518 | 0.7589 | 0.3438 | 1.4732 | 0.4566 | mean | unavailable | mean | 0.3438 | 0.4413 | 0.2334 | 0.2458 | 0.0000 |
| stockout | kg | 30 | — | 0 | — | — | — | — | — | mean | unavailable | — | — | — | — | — | — |
| spikes | each | 7 | 206 | 7 | 1.2857 | 1.8571 | 2.0000 | 6.0000 | 2.4286 | mean | mean | mean | 2.0000 | 2.3299 | 0.3333 | 2.0000 | 0.0000 |
| spikes | each | 14 | 199 | 14 | 5.9286 | 5.7857 | 6.6429 | 9.7857 | 7.3571 | seasonal | seasonal | seasonal | 5.7857 | 16.1710 | 0.5912 | -4.5000 | 0.0000 |
| spikes | each | 30 | 183 | 30 | 3.8333 | 3.6000 | 4.4333 | 7.5667 | 4.9667 | last | last | last | 3.8333 | 11.1908 | 0.5066 | -0.5667 | 0.0000 |
| new | each | 7 | — | 0 | — | — | — | — | — | — | unavailable | — | — | — | — | — | — |
| new | each | 14 | — | 0 | — | — | — | — | — | — | unavailable | — | — | — | — | — | — |
| new | each | 30 | — | 0 | — | — | — | — | — | — | unavailable | — | — | — | — | — | — |

## Synthetic south

Snapshot SHA-256 e7fb606a463cc18a25659eecc10e1531b255d603c585be98350eb0f82f56582f

Local elapsed seconds across all fits and forecasts, including refits

- features 0.098195

- training 0.176152

- prediction 0.048478

| Profile | Unit | Days | Train windows | Test days | Last MAE | Weekly MAE | Mean MAE | Zero MAE | Ridge MAE | Baseline | Live | Tested | MAE | RMSE | WAPE | Bias | Improvement |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| stable | each | 7 | 206 | 7 | 1.8571 | 1.4286 | 1.8571 | 8.4286 | 1.7143 | mean | mean | mean | 1.8571 | 2.2361 | 0.2203 | -0.4286 | 0.0000 |
| stable | each | 14 | 199 | 14 | 2.4286 | 2.5714 | 2.4286 | 9.1429 | 2.4286 | mean | mean | mean | 2.4286 | 3.3806 | 0.2656 | -1.1429 | 0.0000 |
| stable | each | 30 | 183 | 30 | 2.4667 | 2.5667 | 2.4667 | 9.4000 | 2.3667 | last | last | last | 2.4667 | 3.2762 | 0.2624 | -1.4000 | 0.0000 |
| rising | kg | 7 | 206 | 7 | 0.7857 | 0.4107 | 0.2519 | 2.3393 | 0.2403 | mean | mean | mean | 0.2519 | 0.3122 | 0.1077 | 0.0227 | 0.0000 |
| rising | kg | 14 | 199 | 14 | 0.7589 | 0.7589 | 0.5286 | 2.4375 | 0.5447 | mean | ridge | ridge | 0.5447 | 0.6636 | 0.2235 | -0.0241 | -0.0304 |
| rising | kg | 30 | 183 | 30 | 0.6917 | 0.7000 | 0.5719 | 2.6583 | 0.5426 | mean | ridge | ridge | 0.5426 | 0.6930 | 0.2041 | -0.1577 | 0.0512 |
| falling | each | 7 | 206 | 7 | 1.4286 | 1.7143 | 1.5714 | 3.4286 | 1.5714 | mean | ridge | ridge | 1.5714 | 1.8127 | 0.4583 | 0.1429 | 0.0000 |
| falling | each | 14 | 199 | 14 | 1.7857 | 2.3571 | 2.3571 | 2.6429 | 1.5000 | mean | ridge | ridge | 1.5000 | 1.8323 | 0.5676 | 0.7857 | 0.3636 |
| falling | each | 30 | 183 | 30 | 1.9333 | 2.5000 | 2.6000 | 2.8000 | 1.6000 | mean | ridge | ridge | 1.6000 | 2.0494 | 0.5714 | 0.5333 | 0.3846 |
| weekly | each | 7 | 206 | 7 | 9.0000 | 2.8571 | 8.1429 | 11.0000 | 4.4286 | seasonal | ridge | ridge | 4.4286 | 5.6188 | 0.4026 | 1.5714 | -0.5500 |
| weekly | each | 14 | 199 | 14 | 10.1429 | 3.0000 | 8.2857 | 12.1429 | 3.4286 | seasonal | ridge | ridge | 3.4286 | 4.8550 | 0.2824 | 0.2857 | -0.1429 |
| weekly | each | 30 | 183 | 30 | 12.1333 | 4.4000 | 9.0667 | 14.1333 | 4.2667 | seasonal | seasonal | seasonal | 4.4000 | 6.2716 | 0.3113 | -3.3333 | 0.0000 |
| intermittent | kg | 7 | 206 | 7 | 0.0357 | 0.0357 | 0.0614 | 0.0357 | 0.0716 | last | last | last | 0.0357 | 0.0945 | 1.0000 | -0.0357 | 0.0000 |
| intermittent | kg | 14 | 199 | 14 | 0.0357 | 0.0357 | 0.0614 | 0.0357 | 0.0641 | last | last | last | 0.0357 | 0.0945 | 1.0000 | -0.0357 | 0.0000 |
| intermittent | kg | 30 | 183 | 30 | 0.0375 | 0.0375 | 0.0663 | 0.0375 | 0.0640 | zero | zero | zero | 0.0375 | 0.1311 | 1.0000 | -0.0375 | 0.0000 |
| slow | each | 7 | 206 | 7 | 0.1429 | 0.1429 | 0.1429 | 0.1429 | 0.1429 | mean | mean | mean | 0.1429 | 0.3780 | 1.0000 | -0.1429 | 0.0000 |
| slow | each | 14 | 199 | 14 | 0.2857 | 0.2857 | 0.2857 | 0.2857 | 0.2857 | mean | mean | mean | 0.2857 | 0.6547 | 1.0000 | -0.2857 | 0.0000 |
| slow | each | 30 | 183 | 30 | 0.1333 | 0.3000 | 0.1333 | 0.1333 | 0.1333 | last | last | last | 0.1333 | 0.4472 | 1.0000 | -0.1333 | 0.0000 |
| high | each | 7 | 206 | 7 | 13.2857 | 13.1429 | 10.2857 | 176.0000 | 10.8571 | mean | mean | mean | 10.2857 | 11.9284 | 0.0584 | 0.0000 | 0.0000 |
| high | each | 14 | 199 | 14 | 11.5714 | 13.1429 | 9.5714 | 176.1429 | 9.7143 | mean | mean | mean | 9.5714 | 11.3515 | 0.0543 | -0.1429 | 0.0000 |
| high | each | 30 | 183 | 30 | 10.0000 | 10.9333 | 8.3333 | 176.2000 | 8.4333 | mean | mean | mean | 8.3333 | 10.1061 | 0.0473 | -0.2000 | 0.0000 |
| stockout | kg | 7 | 155 | 7 | 0.4464 | 0.2857 | 0.3597 | 1.1429 | 0.3920 | mean | unavailable | mean | 0.3597 | 0.4341 | 0.3147 | 0.0891 | 0.0000 |
| stockout | kg | 14 | 141 | 14 | 0.5089 | 0.5625 | 0.4401 | 1.2411 | 0.4271 | mean | unavailable | mean | 0.4401 | 0.5580 | 0.3546 | -0.0091 | 0.0000 |
| stockout | kg | 30 | — | 0 | — | — | — | — | — | last | unavailable | — | — | — | — | — | — |
| spikes | each | 7 | 206 | 7 | 1.8571 | 2.8571 | 2.7143 | 3.1429 | 2.7143 | last | last | last | 1.8571 | 2.4785 | 0.5909 | -0.1429 | 0.0000 |
| spikes | each | 14 | 199 | 14 | 4.6429 | 4.7857 | 5.2143 | 6.3571 | 5.2143 | last | last | last | 4.6429 | 11.9433 | 0.7303 | -3.3571 | 0.0000 |
| spikes | each | 30 | 183 | 30 | 2.9667 | 3.4667 | 3.3667 | 4.9000 | 3.4000 | mean | mean | mean | 3.3667 | 8.0478 | 0.6871 | 0.1000 | 0.0000 |
| new | each | 7 | — | 0 | — | — | — | — | — | — | unavailable | — | — | — | — | — | — |
| new | each | 14 | — | 0 | — | — | — | — | — | — | unavailable | — | — | — | — | — | — |
| new | each | 30 | — | 0 | — | — | — | — | — | — | unavailable | — | — | — | — | — | — |
