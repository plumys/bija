# bija

아이폰 사파리에서 쓰는 바둑 복기 웹앱입니다. 아이패드와 PC(엣지, 크롬)에서도 열립니다.

## 쓰는 방법

1. https://plumys.github.io/bija/ 를 엽니다.
2. ‘기보 열기’로 SGF나 타이젬 GIB 파일을 고릅니다.
3. ‘분석 시작’을 누릅니다. 처음 한 번은 신경망 파일(38MB)을 내려받습니다.
4. ‘다음 악수’로 악수를 찾아가고, ‘참고도’로 더 좋은 수순과 악수가 나쁜 까닭을 봅니다.

바둑 엔진이 브라우저 안에서 돌기 때문에 기보를 다른 곳으로 보내지 않습니다.
기보와 분석은 그 브라우저 안에만 보관되고, ‘최근 기보’에서 다시 열 수 있습니다.
100판이 넘으면 연 지 오래된 것부터 지워집니다. 원래 기보 파일은 건드리지 않습니다.
설정의 ‘모두 지우기’를 누르면 기보와 분석, 신경망을 한꺼번에 지웁니다.

사파리의 공유 단추에서 ‘홈 화면에 추가’를 누르면 앱처럼 쓸 수 있습니다.
홈 화면의 앱은 사파리와 보관하는 곳이 달라서, 신경망을 한 번 더 내려받고 최근 기보도 따로 쌓입니다.

## 만드는 순서

- [x] 1. 바둑판 만들기
- [x] 2. 아이폰에서 엔진이 되는지 시험
- [x] 3. 바둑 규칙
- [x] 4. SGF 읽기 (타이젬 GIB 포함)
- [x] 5. 악수 찾기
- [x] 6. 참고도
- [x] 7. 다듬기

## 사용한 프로그램

바둑 엔진은 [katago-web](https://github.com/JuneKim0712/katago-web)(MIT)과
[KataGo](https://github.com/lightvector/KataGo)의 신경망
([KataGo Neural Network License](https://katagotraining.org/network_license/), CC0)을 사용합니다.
라이선스 전문은 [THIRD_PARTY_NOTICES.txt](engine/THIRD_PARTY_NOTICES.txt)에 있습니다.
