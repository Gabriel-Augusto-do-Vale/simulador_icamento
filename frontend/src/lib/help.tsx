// Textos de ajuda dos campos (botão "?"). Cada texto explica o que é o campo, o que informar,
// a unidade e como o valor entra no cálculo.
import type { HelpEntry } from '../components/HelpTip'
import type { CraneConfig } from '../types'

const br = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 2 })

export const HELP = {
  modelo: {
    title: 'Marca / modelo do guindaste',
    body: <>
      <p>Qual guindaste será usado neste projeto: <b>MD 300L</b> (Madal Palfinger) ou <b>TM 130</b> (Luna).</p>
      <p>Cada modelo tem a própria tabela de carga, alcance e área de giro. Todo o cálculo passa a seguir a tabela do modelo escolhido.</p>
      <p>Ao trocar de modelo, a configuração volta para a lança principal e o comprimento da lança precisa ser informado de novo.</p>
    </>,
  },
  configuracao: {
    title: 'Configuração da lança',
    body: <>
      <p>Como a lança será montada: só a <b>lança principal</b> ou com a <b>JIB</b> (extensão encaixada na ponta da lança).</p>
      <p>Na MD 300L a JIB pode ter 9,0, 15,5 ou 20,0 m e ser inclinada (offset) em 10°, 25° ou 40°. Na TM 130 a JIB tem 5,1 m.</p>
      <p>Cada configuração usa uma tabela de carga e um gancho diferentes. Com JIB o alcance e a altura aumentam, mas a capacidade cai bastante.</p>
    </>,
  },
  elevGuindaste: {
    title: 'Relevo do guindaste',
    body: <>
      <p>Altura, em <b>metros</b>, do piso onde o guindaste ficará patolado, em relação ao nível de referência (0 m).</p>
      <p>Exemplo: guindaste sobre uma plataforma 1,5 m acima da rua → <b>1,5</b>. No mesmo nível da carga → <b>0</b>.</p>
      <p>Entra na altura que o gancho precisa alcançar: quanto mais alto o guindaste em relação à carga, menos a lança precisa subir.</p>
    </>,
  },
  descricao: {
    title: 'Descrição da carga',
    body: <>
      <p>Nome livre para identificar a peça, por exemplo "Transformador 500 kVA".</p>
      <p>Aparece na cena 3D e no relatório PDF. <b>Não interfere no cálculo.</b></p>
    </>,
  },
  peso: {
    title: 'Peso da carga',
    body: <>
      <p>Peso <b>somente da peça</b> que será içada, em <b>quilos (kg)</b>. Pode digitar 7500 ou 7.500.</p>
      <p>O gancho e os acessórios têm campos próprios e são somados automaticamente, formando a <b>carga efetiva</b>.</p>
      <p>É o valor central da conta: carga efetiva ÷ capacidade da tabela = % de utilização, que define a cor (Ok, perto do limite, no limite ou acima), conforme os limites do projeto.</p>
    </>,
  },
  acessorios: {
    title: 'Peso dos acessórios de içamento',
    body: <>
      <p>Peso, em <b>kg</b>, de tudo o que fica entre o gancho e a carga: lingas, cintas, manilhas, balancim, correntes.</p>
      <p>É somado ao peso da carga e do gancho na carga efetiva. Deixar 0 quando existem acessórios deixa o cálculo otimista.</p>
    </>,
  },
  gancho: (cfg?: CraneConfig): HelpEntry => ({
    title: 'Peso do gancho / moitão',
    body: <>
      <p>Peso, em <b>kg</b>, do bloco do gancho que fica pendurado no cabo.</p>
      <p>Deixe <b>em branco</b> para usar o valor da configuração{cfg ? <> (<b>{br(cfg.hook_weight_kg)} kg</b>, mostrado em cinza)</> : null}, ou digite o peso real do seu gancho.</p>
      {cfg && <p>{cfg.hook_weight_note}</p>}
      <p>É somado à carga na carga efetiva.</p>
    </>,
  }),
  comprimento: {
    title: 'Comprimento da carga',
    body: <>
      <p>Medida da peça <b>no sentido da lança</b> (apontando para o guindaste), em <b>metros</b>.</p>
      <p>Não altera a capacidade da tabela, mas entra na <b>verificação de colisão</b>: uma carga comprida pode encostar no caminhão, nas sapatas ou na lança.</p>
    </>,
  },
  largura: {
    title: 'Largura da carga',
    body: <>
      <p>Medida da peça <b>atravessada em relação à lança</b>, em <b>metros</b>.</p>
      <p>Não altera a capacidade da tabela, mas entra na <b>verificação de colisão</b> com o caminhão e as sapatas.</p>
    </>,
  },
  alturaCarga: {
    title: 'Altura da carga',
    body: <>
      <p>Altura da própria peça, do fundo ao topo, em <b>metros</b>.</p>
      <p><b>Entra no cálculo:</b> o gancho precisa ficar acima do topo da carga, então peças mais altas exigem que a lança alcance mais alto.</p>
    </>,
  },
  distancia: {
    title: 'Distância (raio)',
    body: <>
      <p>Distância <b>horizontal</b>, em <b>metros</b>, entre o <b>centro de giro</b> do guindaste e o <b>centro da carga</b>. É o "raio" das tabelas de carga.</p>
      <p>É o fator que mais pesa: <b>quanto maior o raio, menor a capacidade</b>. Se o raio cair entre duas linhas da tabela, o sistema usa a linha de raio maior (mais segura).</p>
      <p>O guindaste fica fixo no centro da cena. Digitar aqui afasta ou aproxima a carga, mantendo o mesmo giro. Arrastar a carga na cena também muda este valor.</p>
      <p>Se a carga ficar perto demais e encostar no caminhão, nas sapatas ou na lança, o sistema avisa a <b>colisão</b> e a posição fica inviável.</p>
    </>,
  },
  anguloGiro: {
    title: 'Rotação do eixo do guindaste (giro)',
    body: <>
      <p>Para onde a lança está virada em relação à <b>frente do caminhão</b>, vista de cima, em <b>graus</b> (−180° a 180°). O caminhão não se move: só a lança gira. As marcas 0°, 90°, −90° e 180° aparecem no chão da cena.</p>
      <p><b>0°</b> = carga à frente da cabine. <b>90°</b> ou <b>−90°</b> = numa das laterais. <b>180°</b> = atrás do caminhão.</p>
      <p>Define qual parte da tabela vale. MD 300L: <b>área frontal</b> até 55° para cada lado, o resto é <b>lateral/traseira</b>. TM 130: só trabalha <b>atrás</b> do caminhão (de 120° a 180°); Zona I até 16° do eixo traseiro, Zona II de 16° a 60°.</p>
      <p>Digitar aqui (ou usar a barra deslizante) gira a lança com a carga em volta do guindaste, mantendo o raio.</p>
    </>,
  },
  elevacao: {
    title: 'Altura de elevação da carga',
    body: <>
      <p>Quanto o <b>fundo da carga</b> precisa subir, em <b>metros</b>, a partir do piso onde ela está.</p>
      <p>Exemplos: passar por cima de um muro de 3 m → pelo menos <b>3</b>; apoiar numa laje a 6 m → <b>6</b>.</p>
      <p><b>Entra no cálculo:</b> somada à altura da carga e das lingas, dá a altura que o gancho precisa atingir. Se a lança não alcança, a operação fica inviável.</p>
    </>,
  },
  terrenoCarga: {
    title: 'Relevo da carga',
    body: <>
      <p>Altura, em <b>metros</b>, do piso onde a carga está apoiada, em relação ao nível de referência (0 m).</p>
      <p>Exemplo: carga em cima de uma laje a 3 m → <b>3</b>. No chão, mesmo nível do guindaste → <b>0</b>.</p>
      <p>Entra na altura que o gancho precisa alcançar.</p>
    </>,
  },
  lingas: {
    title: 'Altura das lingas',
    body: <>
      <p>Distância vertical, em <b>metros</b>, entre o <b>topo da carga</b> e o <b>gancho</b> com as lingas esticadas. Depende do comprimento das lingas e do ângulo em que trabalham.</p>
      <p><b>Entra no cálculo:</b> soma-se à altura que o gancho precisa atingir.</p>
    </>,
  },
  lanca: (cfg?: CraneConfig): HelpEntry => {
    const cols = cfg ? Object.values(cfg.tables)[0].columns.map(c => c.boom_length_m).filter((v): v is number => v != null) : []
    return {
      title: 'Comprimento da lança',
      body: <>
        <p>Quanto a lança telescópica ficará <b>estendida</b> na operação, em <b>metros</b>, do pé até a ponta da lança.</p>
        <p><b>Deve ser informado pelo operador.</b> O sistema não escolhe, não sugere e não corrige este valor: o número digitado é o usado no cálculo.</p>
        {cfg && <p>Faixa deste guindaste: <b>{br(cfg.boom.min_length_m)} a {br(cfg.boom.max_length_m)} m</b>. Fora dela o cálculo não é feito.</p>}
        <p>Com o comprimento e a distância até a carga, o sistema calcula o ângulo da lança e a altura que o gancho alcança.</p>
        {cols.length > 1 && <p>A tabela deste modelo tem colunas de {cols.map(br).join(' / ')} m. Um comprimento entre duas colunas usa a coluna <b>maior</b> para a capacidade (mais segura).</p>}
      </>,
    }
  },
  lancaFixa: (cfg?: CraneConfig): HelpEntry => ({
    title: 'Comprimento da lança',
    body: <>
      <p>Com a JIB montada, a tabela do fabricante vale apenas com a lança principal <b>totalmente estendida</b>{cfg ? <> ({br(cfg.boom.max_length_m)} m)</> : null}.</p>
      <p>Por isso, nesta configuração o comprimento não é editável. Para usar outro comprimento, escolha a configuração "Lança principal".</p>
    </>,
  }),
  limites: {
    title: 'Limites de situação',
    body: <>
      <p>Percentuais da <b>capacidade da tabela do fabricante</b> que separam as situações neste projeto.</p>
      <p><b>Ok até</b>: abaixo deste valor a carga fica verde. <b>Próximo até</b>: daí até este valor fica amarela. <b>Limite até</b>: daí até este valor fica laranja; acima dele, <b>Ultrapassou</b> (vermelho).</p>
      <p>Os valores precisam ser crescentes e o último não passa de <b>100%</b>, que é o limite do fabricante. Padrão: 75 / 90 / 100.</p>
      <p>Só o dono do projeto e quem tem permissão de edição podem alterar. Os limites são salvos com o projeto e aparecem no relatório PDF.</p>
    </>,
  },
  // ------- painel de resultados
  medidor: {
    title: 'Utilização da capacidade',
    body: <>
      <p>Carga efetiva ÷ capacidade da tabela, em %.</p>
      <p>As faixas <b>Ok</b>, <b>Próximo do limite</b>, <b>No limite máximo</b> e <b>Ultrapassou</b> seguem os percentuais definidos em "Limites de situação" deste projeto (padrão 75 / 90 / 100%).</p>
      <p><b>Inviável</b>: posição ou configuração fora do que a tabela permite, ou carga colidindo com o guindaste.</p>
    </>,
  },
  cargaEfetiva: {
    title: 'Carga efetiva',
    body: <p>Tudo o que o guindaste vai sustentar: peso da carga + gancho/moitão + acessórios, em kg. É o valor comparado com a tabela.</p>,
  },
  capacidade: {
    title: 'Capacidade (tabela)',
    body: <p>Quanto o guindaste pode içar nesta posição, em kg, lido na tabela do fabricante para o raio, a área de giro e o comprimento de lança informados. Abaixo aparece qual linha e coluna da tabela foram usadas.</p>,
  },
  margem: {
    title: 'Margem',
    body: <p>Capacidade da tabela − carga efetiva, em kg. Negativa (em vermelho) significa que a carga passou do limite.</p>,
  },
  cargaMax: {
    title: 'Carga máxima nesta posição',
    body: <p>O maior peso de peça que ainda caberia nesta posição, em kg: capacidade da tabela menos gancho e acessórios.</p>,
  },
  raioRes: {
    title: 'Raio',
    body: <p>Distância horizontal entre o centro de giro e o centro da carga, em metros, e a área da tabela em que a carga está.</p>,
  },
  giroRes: {
    title: 'Ângulo de giro',
    body: <p>Direção da carga em relação à frente do caminhão: 0° à frente, ±90° nas laterais, 180° atrás.</p>,
  },
  lancaRes: {
    title: 'Lança',
    body: <p>Comprimento informado pelo operador e o ângulo que a lança precisa fazer com o chão para a ponta ficar sobre a carga.</p>,
  },
  ganchoRes: {
    title: 'Altura do gancho',
    body: <p>Altura que o gancho alcança com esta lança e este raio, comparada com a altura necessária (terreno + elevação + altura da carga + lingas). Se não alcançar, a operação fica inviável.</p>,
  },
  // ------- outras telas
  permissao: {
    title: 'Permissão de acesso',
    body: <>
      <p><b>Pode ver</b>: a pessoa abre o projeto só para consulta e pode baixar o PDF ou duplicar para ela mesma. Não altera nada.</p>
      <p><b>Pode editar</b>: pode alterar e salvar o projeto, mas não exclui nem compartilha com outras pessoas.</p>
      <p>Só o dono do projeto gerencia quem tem acesso.</p>
    </>,
  },
  perfil: {
    title: 'Perfil do usuário',
    body: <>
      <p><b>Usuário</b>: cria, simula e compartilha os próprios projetos.</p>
      <p><b>Administrador</b>: além disso, cadastra e desativa pessoas, redefine senhas e consulta o registro de atividades. O administrador não vê os projetos dos outros.</p>
    </>,
  },
  senhaTemp: {
    title: 'Senha temporária',
    body: <>
      <p>Senha provisória para o primeiro acesso. A pessoa é obrigada a trocá-la ao entrar.</p>
      <p>Mínimo de 10 caracteres, com letras e números. Envie por um canal seguro.</p>
    </>,
  },
} satisfies Record<string, HelpEntry | ((cfg?: CraneConfig) => HelpEntry)>
