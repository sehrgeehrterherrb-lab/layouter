import type { EquipmentTemplate, Project } from '../../types/layout';
import type { ExportOptions } from './types';
import { loadImageAsync, loadPhotoImagesAsync, makeSafeFilename } from './assets';
import { renderCompleteSheetToCanvas } from './sheetRenderer';

/**
 * Exportiert den kompletten Planbogen (oder reinen Plan) als hochauflösendes PNG.
 */
export async function exportPlanToPng(
  project: Project,
  resolveTemplate: (id: string) => EquipmentTemplate | undefined,
  options: ExportOptions,
): Promise<void> {
  const [floorPlanImg, photoImages] = await Promise.all([
    loadImageAsync(project.floorPlan.imageDataUrl),
    loadPhotoImagesAsync(project),
  ]);
  const targetPxW = options.paperFormat === 'a3' ? 3500 : 2600;
  const { canvas } = renderCompleteSheetToCanvas(
    project,
    resolveTemplate,
    floorPlanImg,
    options,
    targetPxW,
    photoImages,
  );

  const dataUrl = canvas.toDataURL('image/png');
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = makeSafeFilename(options.title || project.meta.name, 'png');
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}
