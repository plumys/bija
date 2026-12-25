// "결과 복사" 단추. 복사가 막히면 직접 고를 수 있게 글을 보여 준다.
export function showReport(text) {
  const button = document.getElementById("copy");
  const box = document.getElementById("report");
  box.textContent = text;
  box.hidden = true;
  button.textContent = "결과 복사";
  button.disabled = false;
  button.onclick = async () => {
    try {
      await navigator.clipboard.writeText(text);
      button.textContent = "복사했어요";
    } catch {
      box.hidden = false;
      button.textContent = "아래 글을 길게 눌러 복사하세요";
    }
  };
}
