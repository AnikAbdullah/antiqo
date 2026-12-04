import { ArrayMaxSize, ArrayMinSize, IsArray, IsInt } from 'class-validator';

export class ReorderImagesDto {
  // Every image id of the product, in the new order. The first is primary.
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(8)
  @IsInt({ each: true })
  imageIds: number[];
}
