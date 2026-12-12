# VR Yudi

Jogos e testes em VR para óculos de celular (tipo Cardboard), feitos em HTML. Controle pela cabeça (giroscópio) e pelas mãos (câmera traseira + MediaPipe).

## Jogos

| Arquivo | O que é |
|---|---|
| `index.html` | Página inicial com todos os jogos |
| `laboratorio-vr.html` | Laboratório VR: quarteirão, carro, casa, pistola, espada, escudo, menu de qualidade e tutorial guiado |
| `treino-maos.html` | Treino das mãos: tocar, pegar e soltar cristais |
| `farol-vr.html` | O Farol das Estrelas: aventura controlada só pela cabeça |
| `gestos-teste.html` | Teste de reconhecimento de gestos |
| `varinha-teste.html` | Teste de objeto colorido, sem IA |
| `VR-Yudi-completo.html` | Tudo num arquivo só (para sites que aceitam um único .html) |

## Como jogar

1. Abra o link do GitHub Pages no **Safari** (iPhone) ou **Chrome** (Android), não dentro de outro app.
2. Aceite **câmera** e **movimento**.
3. Desative o bloqueio de rotação e deite o celular no óculos.
4. No iPhone: Compartilhar → Adicionar à Tela de Início, para tela cheia.

No Laboratório: ✌️ abre o menu · 🤏 pinça clica, puxa e atira · ✊ pega · ✋ solta · 👎 solta arma · 👍 troca a marcha do carro.

## Pesquisa (Laboratório VR → menu → aba Pesquisa)

- **Escala 1:1 em metros.** Altura dos olhos ajustável (1,20 a 1,70 m) e grade de 1 m no chão para conferir.
- **Gravação de dados:** amostras a 20 Hz (posição e rotação da cabeça, velocidade, as duas mãos) e uma lista de eventos com tempo em milissegundos. Ao parar, aparecem no alto da tela os botões para baixar dois arquivos CSV. Nada é enviado para a internet.
- **Código do participante:** acrescente `?p=CODIGO` ao endereço, por exemplo `.../laboratorio-vr.html?p=P01`. O código entra no nome dos arquivos.
- **Pista de 10 m:** cronometra a travessia entre duas linhas (tempo, velocidade média, comprimento do caminho, desvio lateral médio).
- **Teste de alcance:** 10 alvos a 42 cm em posições fixas (tempo por alvo e eficiência do caminho da mão).

### Colunas de `*_amostras.csv`
`t_ms`, `cabeca_x/y/z` (m), `guinada/inclinacao/rolagem_graus`, `velocidade_mps`, `no_carro`, `carro_mps` e, para cada mão (`maoE_`, `maoD_`): `visivel`, `u`, `v` (posição na imagem, 0 a 1), `dist_m` (estimada), `x`, `y`, `z` (m, em relação à cabeça), `pinca_razao`, `punho`, `pinca`, `gesto`.

### Limites conhecidos
- O andar é virtual (com a mão), não é marcha real.
- A distância da mão é estimada por uma câmera só; direção (u, v) e tempos são as medidas confiáveis.
- A mão é lida 15 vezes por segundo. Antes de usar em estudo, validar contra uma referência.
