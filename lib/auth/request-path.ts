// 요청 경로 머리글 — proxy.ts가 화면 요청마다 덮어쓰고, requireSession이 로그인으로 넘길 때 돌아올 주소로 쓴다.
// 까닭(T-45): layout은 아래 화면의 주소를 모른다. 윗 layout(/collect)의 넘김이 아래 화면(/collect/faults)의 것보다 먼저
// 걸려 돌아올 주소가 윗 화면이 되던 결함 — Next 16 proxy로 경로를 넘기는 꼴(nextjs.org/docs/app/api-reference/file-conventions/proxy)
export const REQUEST_PATH_HEADER = "x-sss-request-path"
