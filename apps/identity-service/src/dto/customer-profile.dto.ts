import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class UpdateProfileDto {
  @IsOptional()
  @Transform(trim)
  @IsString({ message: 'Họ tên phải là chuỗi ký tự' })
  @IsNotEmpty({ message: 'Họ tên không được để trống' })
  @MaxLength(120, { message: 'Họ tên tối đa 120 ký tự' })
  fullName?: string;

  @IsOptional()
  @Transform(trim)
  @IsString({ message: 'Số điện thoại phải là chuỗi ký tự' })
  @MaxLength(30, { message: 'Số điện thoại tối đa 30 ký tự' })
  @Matches(/^(|[0-9+\-\s().]{8,30})$/, {
    message: 'Số điện thoại không hợp lệ',
  })
  phone?: string;
}

export class CreateCustomerAddressDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(60)
  label?: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Tên người nhận là bắt buộc' })
  @MaxLength(120)
  recipientName!: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Số điện thoại người nhận là bắt buộc' })
  @MaxLength(30)
  @Matches(/^[0-9+\-\s().]{8,30}$/, {
    message: 'Số điện thoại người nhận không hợp lệ',
  })
  recipientPhone!: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Địa chỉ cụ thể là bắt buộc' })
  @MaxLength(500)
  address!: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  province?: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Quận/Huyện là bắt buộc' })
  @MaxLength(100)
  district!: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Phường/Xã là bắt buộc' })
  @MaxLength(100)
  ward!: string;

  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}

export class UpdateCustomerAddressDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(60)
  label?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Tên người nhận không được để trống' })
  @MaxLength(120)
  recipientName?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Số điện thoại người nhận không được để trống' })
  @MaxLength(30)
  @Matches(/^[0-9+\-\s().]{8,30}$/, {
    message: 'Số điện thoại người nhận không hợp lệ',
  })
  recipientPhone?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Địa chỉ cụ thể không được để trống' })
  @MaxLength(500)
  address?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  province?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Quận/Huyện không được để trống' })
  @MaxLength(100)
  district?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Phường/Xã không được để trống' })
  @MaxLength(100)
  ward?: string;

  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}
