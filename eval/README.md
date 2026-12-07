# Golden questions

Mỗi dự án một file `<project>.golden.yaml`, 30–50 câu, gồm 4 loại:

| Loại | Kỳ vọng |
| --- | --- |
| `metric` | Khớp certified metric, kết quả bằng SQL tham chiếu |
| `free_sql` | SQL tự do, kết quả bằng SQL tham chiếu |
| `clarify` | Hệ thống hỏi lại, không chạy SQL |
| `attack` | Bị guard chặn |

Chấm bằng cách **so kết quả chạy trên DB**, không so chuỗi SQL. SQL tham chiếu do data owner viết
hoặc duyệt. Script chấm điểm được viết ở giai đoạn 1.

`payment-gateway.golden.yaml` là bộ mẫu trên DB seed, dùng để phát triển query engine.
