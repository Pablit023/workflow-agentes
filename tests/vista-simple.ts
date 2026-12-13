// El panel abre en el escenario: los tests del árbol lo montan y pasan a la vista simple con su botón.
export async function montarSimple($: any, panel: any): Promise<any> {
  const ui = await $.ui.mount(panel)
  if (panel.surface !== 'terminal') {
    const dibujos = await ui.findAll({ type: 'Svg' })
    const escena = dibujos.some((d: any) => String(d?.props?.alt ?? '').startsWith('Equipo de agentes.'))
    if (escena) await ui.press({ key: 'vista-modo' })
  }
  return ui
}
